//! Encryption for secrets kept in the database (exchange API keys).
//!
//! XChaCha20-Poly1305 with a key derived from `BITONE_SECRET` in `.env` (install.sh generates it). The key never goes
//! in the database, so a copy of `bitone.db` alone doesn't reveal any exchange key. Without `BITONE_SECRET` (a
//! development run), a key file is made next to the database instead, with a warning.

use std::{path::Path, sync::Arc};

use base64::{Engine, engine::general_purpose::STANDARD};
use chacha20poly1305::{
    XChaCha20Poly1305, XNonce,
    aead::{Aead, KeyInit},
};
use sha2::{Digest, Sha256};

const PREFIX: &str = "v1:";

#[derive(Clone)]
pub struct Secrets(Arc<XChaCha20Poly1305>);

impl Secrets {
    pub fn load(data_dir: &Path) -> Self {
        let material = match std::env::var("BITONE_SECRET").ok().filter(|s| s.trim().len() >= 32) {
            Some(s) => s.trim().to_string(),
            None => {
                let file = data_dir.join("secret.key");
                let existing = std::fs::read_to_string(&file).ok().filter(|s| s.trim().len() >= 32);
                let s = existing.unwrap_or_else(|| {
                    let s = hex::encode(rand::random::<[u8; 32]>());
                    let _ = std::fs::create_dir_all(data_dir);
                    if let Err(e) = std::fs::write(&file, &s) {
                        tracing::error!("couldn't save {}: {e}", file.display());
                    }
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::PermissionsExt;
                        let _ = std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600));
                    }
                    s
                });
                tracing::warn!("BITONE_SECRET isn't set, so exchange keys are encrypted with {} instead. Set it in .env for a real install.", file.display());
                s.trim().to_string()
            }
        };
        let key = Sha256::new().chain_update(b"bitone secrets v1\0").chain_update(material.as_bytes()).finalize();
        Secrets(Arc::new(XChaCha20Poly1305::new_from_slice(&key).expect("32-byte key")))
    }

    pub fn encrypt(&self, plaintext: &str) -> String {
        let nonce_bytes = rand::random::<[u8; 24]>();
        let nonce = XNonce::from(nonce_bytes);
        let ct = self.0.encrypt(&nonce, plaintext.as_bytes()).expect("encryption can't fail for in-memory data");
        let mut out = nonce_bytes.to_vec();
        out.extend(ct);
        format!("{PREFIX}{}", STANDARD.encode(out))
    }

    /// None when it can't be decrypted: a different BITONE_SECRET, or tampered data.
    pub fn decrypt(&self, stored: &str) -> Option<String> {
        let raw = STANDARD.decode(stored.strip_prefix(PREFIX)?).ok()?;
        if raw.len() < 24 + 16 {
            return None;
        }
        let (nonce, ct) = raw.split_at(24);
        let nonce = XNonce::try_from(nonce).ok()?;
        String::from_utf8(self.0.decrypt(&nonce, ct).ok()?).ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_tamper() {
        let dir = std::env::temp_dir().join(format!("bitone-secrets-{}", rand::random::<u32>()));
        let s = Secrets::load(&dir);
        let enc = s.encrypt("api-key:secret");
        assert!(enc.starts_with("v1:") && !enc.contains("secret"));
        assert_eq!(s.decrypt(&enc).as_deref(), Some("api-key:secret"));
        // Same plaintext, different ciphertext (random nonce).
        assert_ne!(enc, s.encrypt("api-key:secret"));
        let mut bad = enc.clone();
        bad.pop();
        bad.push(if enc.ends_with('A') { 'B' } else { 'A' });
        assert_eq!(s.decrypt(&bad), None);
        let _ = std::fs::remove_dir_all(dir);
    }
}
