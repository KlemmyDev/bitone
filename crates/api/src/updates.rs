//! Whether a newer BitOne is on GitHub, and asking the host to install it.
//!
//! Same design as WattsMyPower: the app never updates itself (it has no source and mustn't
//! control Docker). It follows a release channel, compares the channel's commit with the one
//! it was built from, and for "Update now" leaves a request in data/update/ that updater.sh
//! (cron on the host, set up by install.sh) acts on by running install.sh. updater.sh reports
//! back through updater.json, status.json and update.log in the same folder.
//!
//! Channels: nightly = latest main; beta = newest v* tag incl. -beta.N; stable = newest plain v* tag.

use std::{path::PathBuf, sync::Arc, time::Duration};

use axum::{Json, Router, extract::State, routing::{get, post, put}};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::{AppState, auth::User, config::Config, db::now, error::{ApiError, ApiResult}};

const API: &str = "https://api.github.com";
const CHANNELS: [&str; 3] = ["nightly", "beta", "stable"];
const DEFAULT_CHANNEL: &str = "beta";
const FIRST_CHECK: u64 = 60;
const EVERY: u64 = 6 * 3600;
const UPDATER_GONE: i64 = 180;
const STALE_REQUEST: i64 = 900;
const LOG_LINES: usize = 12;

#[derive(Clone, Serialize, Default)]
pub struct Latest {
    pub channel: String,
    pub version: Option<String>,
    pub commit: Option<String>,
    /// "update" | "older" | "current" | "unknown"
    pub state: String,
    pub ahead_by: u64,
    pub behind_by: u64,
    pub url: Option<String>,
    pub checked_at: i64,
    pub error: Option<String>,
}

pub struct Updates {
    cfg: Config,
    dir: PathBuf,
    http: reqwest::Client,
    latest: Mutex<Option<Latest>>,
}

/// Sort key for v2026.12.0 / v2026.12.0-beta / v2026.12.0-beta.2 (betas before their release).
pub fn tag_key(name: &str) -> Option<(Vec<u64>, bool, u64)> {
    let v = name.strip_prefix('v')?;
    let (nums, pre) = match v.split_once('-') {
        Some((n, p)) => (n, Some(p)),
        None => (v, None),
    };
    let parts: Option<Vec<u64>> = nums.split('.').map(|p| p.parse().ok()).collect();
    let parts = parts.filter(|p| p.len() >= 3)?;
    match pre {
        None => Some((parts, true, 0)),
        Some("beta") => Some((parts, false, 1)),
        Some(p) => p.strip_prefix("beta.").and_then(|n| n.parse().ok()).map(|n| (parts, false, n)),
    }
}

pub fn newest_tag<'a>(names: impl Iterator<Item = &'a str>, channel: &str) -> Option<&'a str> {
    names
        .filter_map(|n| tag_key(n).map(|k| (k, n)))
        .filter(|((_, stable, _), _)| channel == "beta" || *stable)
        .max_by(|a, b| a.0.cmp(&b.0))
        .map(|(_, n)| n)
}

impl Updates {
    pub fn new(cfg: &Config) -> Arc<Self> {
        let dir = cfg.data_dir.join("update");
        let _ = std::fs::create_dir_all(&dir);
        let http = reqwest::Client::builder()
            .user_agent(format!("bitone/{}", cfg.version))
            .timeout(Duration::from_secs(20))
            .build()
            .expect("http client");
        Arc::new(Self { cfg: cfg.clone(), dir, http, latest: Mutex::new(None) })
    }

    pub fn spawn_checker(self: &Arc<Self>) {
        if !self.cfg.update_check {
            return;
        }
        let me = self.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(FIRST_CHECK)).await;
            loop {
                me.check().await;
                tokio::time::sleep(Duration::from_secs(EVERY)).await;
            }
        });
    }

    pub fn channel(&self) -> String {
        std::fs::read_to_string(self.dir.join("channel"))
            .ok()
            .map(|c| c.trim().to_string())
            .filter(|c| CHANNELS.contains(&c.as_str()))
            .unwrap_or_else(|| DEFAULT_CHANNEL.into())
    }

    async fn gh(&self, path: &str) -> Result<Value, String> {
        let res = self.http.get(format!("{API}{path}")).header("Accept", "application/vnd.github+json").send().await.map_err(|e| {
            if e.is_timeout() { "GitHub didn't answer in time".to_string() } else { "couldn't reach GitHub".to_string() }
        })?;
        match res.status().as_u16() {
            200 => res.json().await.map_err(|_| "GitHub sent something unexpected".into()),
            403 | 429 => Err("GitHub's limit for checks was reached; it'll try again later".into()),
            404 => Err(format!("GitHub doesn't know {} (is the repository public?)", self.cfg.repo)),
            s => Err(format!("GitHub answered {s}")),
        }
    }

    async fn check_inner(&self, channel: &str) -> Result<Latest, String> {
        let repo = &self.cfg.repo;
        let (version, commit, url) = if channel == "nightly" {
            let c = self.gh(&format!("/repos/{repo}/commits/main")).await?;
            let sha = c["sha"].as_str().ok_or("no commit on main")?.to_string();
            (None, sha.clone(), Some(format!("https://github.com/{repo}/commit/{sha}")))
        } else {
            let tags = self.gh(&format!("/repos/{repo}/tags?per_page=100")).await?;
            let arr = tags.as_array().cloned().unwrap_or_default();
            let Some(name) = newest_tag(arr.iter().filter_map(|t| t["name"].as_str()), channel) else {
                return Ok(Latest { channel: channel.into(), state: "unknown".into(), error: Some(format!("nothing has been released on the {channel} channel yet")), checked_at: now(), ..Default::default() });
            };
            let sha = arr.iter().find(|t| t["name"] == name).and_then(|t| t["commit"]["sha"].as_str()).unwrap_or_default().to_string();
            (Some(name.trim_start_matches('v').to_string()), sha, Some(format!("https://github.com/{repo}/releases/tag/{name}")))
        };

        let (mut state, mut ahead, mut behind) = ("unknown".to_string(), 0, 0);
        if !self.cfg.commit.is_empty() {
            if self.cfg.commit == commit {
                state = "current".into();
            } else if let Ok(cmp) = self.gh(&format!("/repos/{repo}/compare/{}...{}", self.cfg.commit, commit)).await {
                ahead = cmp["ahead_by"].as_u64().unwrap_or(0);
                behind = cmp["behind_by"].as_u64().unwrap_or(0);
                state = if ahead > 0 { "update" } else if behind > 0 { "older" } else { "current" }.into();
            }
        }
        if state == "unknown" {
            // A build without a known commit (local or not from install.sh): compare versions.
            // Only the numbers: this build's own version never carries "-beta", so 2026.12.0-beta is this version.
            if let (Some((v, ..)), Some((mine, ..))) = (version.as_deref().and_then(|v| tag_key(&format!("v{v}"))), tag_key(&format!("v{}", self.cfg.version))) {
                state = match v.cmp(&mine) {
                    std::cmp::Ordering::Greater => "update",
                    std::cmp::Ordering::Less => "older",
                    std::cmp::Ordering::Equal => "current",
                }
                .into();
            }
        }
        Ok(Latest { channel: channel.into(), version, commit: Some(commit), state, ahead_by: ahead, behind_by: behind, url, checked_at: now(), error: None })
    }

    pub async fn check(&self) -> Latest {
        let channel = self.channel();
        let latest = self.check_inner(&channel).await.unwrap_or_else(|e| Latest {
            channel: channel.clone(),
            state: "unknown".into(),
            checked_at: now(),
            error: Some(e),
            ..Default::default()
        });
        *self.latest.lock().await = Some(latest.clone());
        latest
    }

    fn read_json(&self, name: &str) -> Option<Value> {
        serde_json::from_str(&std::fs::read_to_string(self.dir.join(name)).ok()?).ok()
    }

    fn installer(&self) -> Value {
        match self.read_json("updater.json") {
            Some(u) if now() - u["seen_at"].as_i64().unwrap_or(0) <= UPDATER_GONE => json!({
                "present": true, "can_update": u["can_update"].as_bool().unwrap_or(false), "why": u["why"],
            }),
            _ => json!({
                "present": false, "can_update": false,
                "why": "The updater isn't running on this machine. Install with install.sh (it sets up updater.sh), or update by hand with: bash install.sh",
            }),
        }
    }

    fn log_tail(&self) -> Vec<String> {
        let text = std::fs::read_to_string(self.dir.join("update.log")).unwrap_or_default();
        let clean = |l: &str| {
            let mut out = String::new();
            let mut esc = false;
            for ch in l.chars() {
                if ch == '\x1b' { esc = true; continue; }
                if esc { if ch.is_ascii_alphabetic() { esc = false; } continue; }
                out.push(ch);
            }
            out
        };
        let lines: Vec<String> = text.lines().map(clean).filter(|l| !l.trim().is_empty()).collect();
        lines[lines.len().saturating_sub(LOG_LINES)..].to_vec()
    }

    pub async fn status(&self) -> Value {
        let latest = self.latest.lock().await.clone();
        json!({
            "version": self.cfg.version,
            "commit": if self.cfg.commit.is_empty() { None } else { Some(&self.cfg.commit) },
            "repo": self.cfg.repo,
            "channel": self.channel(),
            "channels": CHANNELS,
            "auto_check": self.cfg.update_check,
            "latest": latest.filter(|l| l.channel == self.channel()),
            "installer": self.installer(),
            "requested": self.dir.join("request").exists(),
            "progress": self.read_json("status.json"),
            "log": self.log_tail(),
        })
    }

    /// The version (or short commit) waiting to be installed, if the last check found one.
    pub async fn available(&self) -> Option<String> {
        let l = self.latest.lock().await.clone()?;
        (l.state == "update" && l.channel == self.channel()).then(|| l.version.clone().unwrap_or_else(|| l.commit.clone().unwrap_or_default().chars().take(7).collect()))
    }

    pub async fn set_channel(&self, channel: &str) -> ApiResult<()> {
        if !CHANNELS.contains(&channel) {
            return Err(ApiError::bad("There's no such channel: it's nightly, beta or stable."));
        }
        let tmp = self.dir.join(".channel.tmp");
        std::fs::write(&tmp, format!("{channel}\n")).and_then(|_| std::fs::rename(&tmp, self.dir.join("channel"))).map_err(ApiError::internal)?;
        *self.latest.lock().await = None;
        Ok(())
    }

    pub fn request_install(&self) -> ApiResult<()> {
        let inst = self.installer();
        if !inst["can_update"].as_bool().unwrap_or(false) {
            return Err(ApiError::conflict(inst["why"].as_str().unwrap_or("This machine can't update itself.").to_string()));
        }
        if let Some(p) = self.read_json("status.json") {
            if p["state"] == "running" {
                return Err(ApiError::conflict("An update is already running."));
            }
        }
        // Only the request's time matters to updater.sh; nothing in it is read.
        std::fs::write(self.dir.join("request"), now().to_string()).map_err(ApiError::internal)?;
        let _ = STALE_REQUEST;
        Ok(())
    }
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(status))
        .route("/check", post(check_now))
        .route("/channel", put(set_channel))
        .route("/install", post(install))
}

async fn status(State(s): State<AppState>, _u: User) -> Json<Value> {
    Json(s.updates.status().await)
}

async fn check_now(State(s): State<AppState>, _u: User) -> Json<Value> {
    s.updates.check().await;
    Json(s.updates.status().await)
}

#[derive(Deserialize)]
struct ChannelBody {
    channel: String,
}

async fn set_channel(State(s): State<AppState>, u: User, Json(b): Json<ChannelBody>) -> ApiResult<Json<Value>> {
    s.updates.set_channel(&b.channel).await?;
    let (actor, ch) = (u.username.clone(), b.channel.clone());
    s.db.with(move |c| crate::audit::note(c, crate::audit::Entry { vault_id: None, category: "system", event: "Release channel changed", actor: &actor, source: "Settings", detail: &format!("Now following {ch}"), status: "ok" })).await;
    s.updates.check().await;
    Ok(Json(s.updates.status().await))
}

async fn install(State(s): State<AppState>, u: User) -> ApiResult<Json<Value>> {
    s.updates.request_install()?;
    let to = s.updates.available().await.unwrap_or_else(|| "the channel's version".into());
    let actor = u.username.clone();
    s.db.with(move |c| crate::audit::note(c, crate::audit::Entry { vault_id: None, category: "system", event: "Update requested", actor: &actor, source: "Settings", detail: &format!("To {to}. The host's updater installs it."), status: "info" })).await;
    Ok(Json(s.updates.status().await))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tags_order_betas_before_release() {
        let tags = ["v2026.12.0-beta", "v2026.12.0", "v2026.12.1-beta.2", "v2026.12.1-beta", "junk", "v2026.11.9"];
        assert_eq!(newest_tag(tags.iter().copied(), "beta"), Some("v2026.12.1-beta.2"));
        assert_eq!(newest_tag(tags.iter().copied(), "stable"), Some("v2026.12.0"));
        assert!(tag_key("v2026.12.0").unwrap() > tag_key("v2026.12.0-beta.9").unwrap());
        // A build's own version has no suffix: by numbers alone its beta is the same version.
        assert_eq!(tag_key("v2026.12.0-beta").unwrap().0, tag_key("v2026.12.0").unwrap().0);
    }
}
