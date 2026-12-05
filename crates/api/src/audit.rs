//! The audit log: every security-relevant thing that happens, each entry hashed with the one before it, so editing
//! or removing an entry breaks the chain from there on (`verify` finds where).

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::db::now;

const GENESIS: &str = "0000000000000000000000000000000000000000000000000000000000000000";

/// security | transfer | device | policy | system
pub struct Entry<'a> {
    pub vault_id: Option<i64>,
    pub category: &'a str,
    pub event: &'a str,
    pub actor: &'a str,
    pub source: &'a str,
    pub detail: &'a str,
    /// ok | info | alert
    pub status: &'a str,
}

#[allow(clippy::too_many_arguments)]
fn digest(prev: &str, at: i64, vault: Option<i64>, category: &str, event: &str, actor: &str, source: &str, detail: &str, status: &str) -> String {
    let mut h = Sha256::new();
    for part in [prev, &at.to_string(), &vault.map(|v| v.to_string()).unwrap_or_default(), category, event, actor, source, detail, status] {
        h.update((part.len() as u64).to_be_bytes());
        h.update(part.as_bytes());
    }
    hex::encode(h.finalize())
}

/// Add an entry. Call inside `Db::with` so the read of the previous hash and the insert can't interleave.
pub fn record(c: &Connection, e: Entry) -> rusqlite::Result<()> {
    let prev: String = c
        .query_row("SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1", [], |r| r.get(0))
        .optional()?
        .unwrap_or_else(|| GENESIS.into());
    let at = now();
    let hash = digest(&prev, at, e.vault_id, e.category, e.event, e.actor, e.source, e.detail, e.status);
    c.execute(
        "INSERT INTO audit_log (at, vault_id, category, event, actor, source, detail, status, prev_hash, hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![at, e.vault_id, e.category, e.event, e.actor, e.source, e.detail, e.status, prev, hash],
    )?;
    Ok(())
}

/// Log, but never fail the action being logged over it (the failure itself is logged).
pub fn note(c: &Connection, e: Entry) {
    if let Err(err) = record(c, e) {
        tracing::error!("couldn't write to the audit log: {err}");
    }
}

#[derive(Serialize)]
pub struct Verified {
    pub ok: bool,
    pub entries: i64,
    /// The first entry whose hash doesn't match.
    pub broken_at: Option<i64>,
}

pub fn verify(c: &Connection) -> rusqlite::Result<Verified> {
    let mut st = c.prepare("SELECT id, at, vault_id, category, event, actor, source, detail, status, prev_hash, hash FROM audit_log ORDER BY id")?;
    let mut rows = st.query([])?;
    let (mut prev, mut n) = (GENESIS.to_string(), 0i64);
    while let Some(r) = rows.next()? {
        n += 1;
        let id: i64 = r.get(0)?;
        let stored_prev: String = r.get(9)?;
        let stored: String = r.get(10)?;
        let expect = digest(&prev, r.get(1)?, r.get(2)?, &r.get::<_, String>(3)?, &r.get::<_, String>(4)?, &r.get::<_, String>(5)?, &r.get::<_, String>(6)?, &r.get::<_, String>(7)?, &r.get::<_, String>(8)?);
        if stored_prev != prev || stored != expect {
            return Ok(Verified { ok: false, entries: n, broken_at: Some(id) });
        }
        prev = stored;
    }
    Ok(Verified { ok: true, entries: n, broken_at: None })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    #[tokio::test]
    async fn chain_breaks_when_edited() {
        let db = Db::memory();
        db.with(|c| {
            for i in 0..3 {
                record(c, Entry { vault_id: None, category: "security", event: &format!("e{i}"), actor: "You", source: "test", detail: "", status: "ok" }).unwrap();
            }
            assert!(verify(c).unwrap().ok);
            c.execute("UPDATE audit_log SET detail = 'tampered' WHERE id = 2", []).unwrap();
            let v = verify(c).unwrap();
            assert!(!v.ok);
            assert_eq!(v.broken_at, Some(2));
        })
        .await;
    }
}
