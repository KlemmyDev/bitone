//! Runtime settings, all from the environment (see .env.example).

use std::{net::IpAddr, path::PathBuf};

use url::Url;

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: IpAddr,
    pub port: u16,
    pub data_dir: PathBuf,
    /// The URL people open BitOne at. Passkeys are tied to it.
    pub origin: Url,
    /// Passkey relying-party ID: the origin's host unless set.
    pub rp_id: String,
    pub repo: String,
    pub commit: String,
    pub version: &'static str,
    pub update_check: bool,
}

impl Config {
    pub fn from_env() -> Self {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.trim().is_empty());
        let origin = var("BITONE_ORIGIN")
            .and_then(|o| Url::parse(&o).ok())
            .unwrap_or_else(|| Url::parse("http://localhost:3000").unwrap());
        let rp_id = var("BITONE_RP_ID").unwrap_or_else(|| origin.host_str().unwrap_or("localhost").to_string());
        Config {
            bind: var("BITONE_BIND").and_then(|b| b.parse().ok()).unwrap_or([127, 0, 0, 1].into()),
            port: var("PORT").and_then(|p| p.parse().ok()).unwrap_or(8080),
            data_dir: var("BITONE_DATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("data")),
            origin,
            rp_id,
            repo: var("BITONE_REPO").unwrap_or_else(|| "KlemmyDev/bitone".into()),
            commit: var("BITONE_COMMIT").unwrap_or_default(),
            version: env!("CARGO_PKG_VERSION"),
            update_check: var("BITONE_UPDATE_CHECK").map(|v| v != "off" && v != "0" && v != "false").unwrap_or(true),
        }
    }

    pub fn secure_cookies(&self) -> bool {
        self.origin.scheme() == "https"
    }
}
