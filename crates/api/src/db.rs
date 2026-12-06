//! SQLite store (data/bitone.db). One connection behind a mutex: BitOne is a
//! single-household app, so writes are rare and tiny. Call through `with`.

use std::{path::Path, sync::{Arc, Mutex}};

use rusqlite::Connection;

#[derive(Clone)]
pub struct Db(Arc<Mutex<Connection>>);

const MIGRATIONS: &[&str] = &[
    // 1: accounts, passkeys, sessions
    "CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE passkeys (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cred_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        passkey TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_used_at INTEGER
    );
    CREATE TABLE sessions (
        id INTEGER PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        method TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        ip TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    );",
    // 2: real data: vaults and what's in them, policies, the audit log, settings
    "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE vaults (
        id INTEGER PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        palette TEXT NOT NULL DEFAULT 'orange',
        created_at INTEGER NOT NULL
    );
    CREATE TABLE wallets (
        id INTEGER PRIMARY KEY,
        vault_id INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        device TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        descriptor TEXT NOT NULL,
        script TEXT NOT NULL,
        account INTEGER NOT NULL DEFAULT 0,
        balance_sats INTEGER NOT NULL DEFAULT 0,
        last_synced_at INTEGER,
        seed_checked_at INTEGER,
        created_at INTEGER NOT NULL,
        UNIQUE (vault_id, descriptor)
    );
    CREATE TABLE exchange_accounts (
        id INTEGER PRIMARY KEY,
        vault_id INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        name TEXT NOT NULL,
        key_ciphertext TEXT NOT NULL,
        balance_sats INTEGER NOT NULL DEFAULT 0,
        can_trade INTEGER,
        can_withdraw INTEGER,
        last_synced_at INTEGER,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE addresses (
        id INTEGER PRIMARY KEY,
        vault_id INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        address TEXT NOT NULL,
        kind TEXT NOT NULL,
        verified_on TEXT,
        trusted_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE (vault_id, address)
    );
    CREATE TABLE policies (
        id INTEGER PRIMARY KEY,
        vault_id INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        value REAL NOT NULL,
        notify INTEGER NOT NULL DEFAULT 1,
        require_device INTEGER NOT NULL DEFAULT 1,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (vault_id, kind)
    );
    CREATE TABLE balance_snapshots (
        vault_id INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        self_sats INTEGER NOT NULL,
        exchange_sats INTEGER NOT NULL,
        PRIMARY KEY (vault_id, day)
    );
    CREATE TABLE alert_dismissals (
        vault_id INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        until INTEGER NOT NULL,
        PRIMARY KEY (vault_id, key)
    );
    CREATE TABLE audit_log (
        id INTEGER PRIMARY KEY,
        at INTEGER NOT NULL,
        vault_id INTEGER,
        category TEXT NOT NULL,
        event TEXT NOT NULL,
        actor TEXT NOT NULL,
        source TEXT NOT NULL,
        detail TEXT NOT NULL,
        status TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        hash TEXT NOT NULL
    );
    CREATE INDEX audit_vault ON audit_log (vault_id, id);",
    // 3: wallet sync: transactions, sync status, the next receive address
    "ALTER TABLE wallets ADD COLUMN last_sync_error TEXT;
    ALTER TABLE wallets ADD COLUMN sync_source TEXT;
    ALTER TABLE wallets ADD COLUMN next_address TEXT;
    ALTER TABLE wallets ADD COLUMN next_index INTEGER;
    ALTER TABLE wallets ADD COLUMN pending_sats INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE wallet_txs (
        wallet_id INTEGER NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
        txid TEXT NOT NULL,
        height INTEGER,
        time INTEGER NOT NULL,
        net_sats INTEGER NOT NULL,
        fee_sats INTEGER,
        PRIMARY KEY (wallet_id, txid)
    );
    CREATE INDEX wallet_txs_time ON wallet_txs (wallet_id, time);",
    // 4: incremental sync: BDK's wallet state between syncs, and when the last full scan ran
    "ALTER TABLE wallets ADD COLUMN bdk_state TEXT;
    ALTER TABLE wallets ADD COLUMN full_scan_at INTEGER;",
    // 5: exchange sync status
    "ALTER TABLE exchange_accounts ADD COLUMN last_sync_error TEXT;
    ALTER TABLE exchange_accounts ADD COLUMN key_hint TEXT;
    ALTER TABLE exchange_accounts ADD COLUMN pending_sats INTEGER NOT NULL DEFAULT 0;",
];

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let conn = Connection::open(path)?;
        Self::init(conn)
    }

    #[cfg(test)]
    pub fn memory() -> Self {
        Self::init(Connection::open_in_memory().unwrap()).unwrap()
    }

    fn init(conn: Connection) -> rusqlite::Result<Self> {
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;")?;
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(version as usize) {
            conn.execute_batch(&format!("BEGIN; {sql} PRAGMA user_version = {}; COMMIT;", i + 1))?;
        }
        Ok(Db(Arc::new(Mutex::new(conn))))
    }

    /// Run blocking SQL off the async runtime.
    pub async fn with<T: Send + 'static>(&self, f: impl FnOnce(&Connection) -> T + Send + 'static) -> T {
        let db = self.0.clone();
        tokio::task::spawn_blocking(move || {
            let conn = db.lock().unwrap_or_else(|e| e.into_inner());
            f(&conn)
        })
        .await
        .expect("db task panicked")
    }
}

pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn get_setting(c: &Connection, key: &str) -> rusqlite::Result<Option<String>> {
    use rusqlite::OptionalExtension;
    c.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0)).optional()
}

pub fn set_setting(c: &Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, value],
    )
    .map(|_| ())
}
