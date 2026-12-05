//! The household account: first-run setup, passwords, passkeys and sessions.
//!
//! - Setup needs the one-time code printed in the server log (and kept in data/setup-code) so
//!   whoever reaches a fresh install first can't claim it without access to the machine.
//! - The password is the backup way in and can't be removed; passkeys are the everyday way.
//! - Sessions are random tokens in an HttpOnly cookie; only their SHA-256 is stored.

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex},
};

use argon2::{Argon2, PasswordHasher, PasswordVerifier};
use axum::{
    Json, Router,
    extract::{FromRequestParts, Path, State},
    http::{HeaderMap, request::Parts},
    routing::{delete, get, post, put},
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use uuid::Uuid;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use webauthn_rs::prelude::*;

use crate::{
    AppState,
    config::Config,
    db::{Db, now},
    error::{ApiError, ApiResult},
};

pub const COOKIE: &str = "bitone_session";
const SESSION_DAYS: i64 = 30;
const MIN_PASSWORD: usize = 10;
const CEREMONY_SECS: i64 = 300;
const CODE_LETTERS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

enum Pending {
    Register { user_id: i64, state: PasskeyRegistration, expires: i64 },
    Login { state: DiscoverableAuthentication, expires: i64 },
}

pub struct Auth {
    /// None when BitOne's address can't carry passkeys (a plain IP, say): password only.
    webauthn: Option<Webauthn>,
    pending: Mutex<HashMap<String, Pending>>,
    failures: Mutex<HashMap<String, (u32, i64)>>,
    code_file: PathBuf,
    secure: bool,
}

#[derive(Clone, Debug)]
pub struct User {
    pub id: i64,
    pub uuid: Uuid,
    pub username: String,
    pub session_id: i64,
}

fn random_token() -> String {
    hex::encode(rand::random::<[u8; 32]>())
}

fn hash_token(t: &str) -> String {
    hex::encode(Sha256::digest(t.as_bytes()))
}

fn hash_password(pw: &str) -> ApiResult<String> {
    Argon2::default().hash_password(pw.as_bytes()).map(|h| h.to_string()).map_err(ApiError::internal)
}

fn password_ok(pw: &str, hash: &str) -> bool {
    Argon2::default().verify_password(pw.as_bytes(), hash).is_ok()
}

fn check_new_password(pw: &str) -> ApiResult<()> {
    if pw.chars().count() < MIN_PASSWORD {
        return Err(ApiError::bad(format!("Use at least {MIN_PASSWORD} characters for the password.")));
    }
    Ok(())
}

fn plain_code(c: &str) -> String {
    c.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase()
}

impl Auth {
    pub fn new(cfg: &Config) -> Self {
        let webauthn = passkeys_possible(cfg)
            .then(|| {
                WebauthnBuilder::new(&cfg.rp_id, &cfg.origin)
                    .and_then(|b| b.rp_name("BitOne").allow_any_port(cfg.rp_id == "localhost").build())
                    .map_err(|e| tracing::warn!("passkeys are off: BITONE_ORIGIN {} and BITONE_RP_ID {} don't fit together ({e})", cfg.origin, cfg.rp_id))
                    .ok()
            })
            .flatten();
        if webauthn.is_none() {
            tracing::warn!(
                "passkeys are off: they need BitOne at an https:// address with a hostname (or localhost), and BITONE_ORIGIN is {}. Sign in with the password.",
                cfg.origin
            );
        }
        Self {
            webauthn,
            pending: Mutex::default(),
            failures: Mutex::default(),
            code_file: cfg.data_dir.join("setup-code"),
            secure: cfg.secure_cookies(),
        }
    }

    pub fn passkeys_enabled(&self) -> bool {
        self.webauthn.is_some()
    }

    fn webauthn(&self) -> ApiResult<&Webauthn> {
        self.webauthn.as_ref().ok_or_else(|| {
            ApiError::conflict("Passkeys need BitOne to be opened at an https:// address with a hostname. Use your password for now.")
        })
    }

    /// With no account yet, make (or reuse) the one-time setup code and log it.
    pub async fn announce_setup_code(&self, db: &Db) {
        let has_user = db.with(|c| c.query_row("SELECT EXISTS(SELECT 1 FROM users)", [], |r| r.get::<_, bool>(0))).await;
        if has_user.unwrap_or(true) {
            let _ = std::fs::remove_file(&self.code_file);
            return;
        }
        let code = match std::fs::read_to_string(&self.code_file) {
            Ok(c) if plain_code(&c).len() == 8 => plain_code(&c),
            _ => {
                let bytes = rand::random::<[u8; 8]>();
                let c: String = bytes.iter().map(|b| CODE_LETTERS[*b as usize % CODE_LETTERS.len()] as char).collect();
                if let Err(e) = std::fs::write(&self.code_file, &c) {
                    tracing::warn!("couldn't save the setup code to {}: {e}", self.code_file.display());
                }
                c
            }
        };
        tracing::warn!("BitOne has no account yet. Open it and use set-up code {}-{} to create one.", &code[..4], &code[4..]);
    }

    fn read_code(&self) -> Option<String> {
        std::fs::read_to_string(&self.code_file).ok().map(|c| plain_code(&c)).filter(|c| c.len() == 8)
    }

    fn throttle_wait(&self, key: &str) -> Option<i64> {
        let f = self.failures.lock().unwrap();
        let (count, last) = *f.get(key)?;
        if count < 5 {
            return None;
        }
        let wait = (1i64 << (count - 5).min(6)) * 30; // 30 s, doubling, up to 32 min
        let left = last + wait - now();
        (left > 0).then_some(left)
    }

    fn fail(&self, key: &str) {
        let mut f = self.failures.lock().unwrap();
        let e = f.entry(key.to_string()).or_insert((0, 0));
        e.0 += 1;
        e.1 = now();
    }

    fn clear(&self, key: &str) {
        self.failures.lock().unwrap().remove(key);
    }

    fn take_pending(&self, id: &str) -> Option<Pending> {
        let mut p = self.pending.lock().unwrap();
        let t = now();
        p.retain(|_, v| match v {
            Pending::Register { expires, .. } | Pending::Login { expires, .. } => *expires > t,
        });
        p.remove(id)
    }

    fn cookie(&self, token: String) -> Cookie<'static> {
        Cookie::build((COOKIE, token))
            .path("/")
            .http_only(true)
            .same_site(SameSite::Lax)
            .secure(self.secure)
            .max_age(time_days(SESSION_DAYS))
            .build()
    }
}

/// Passkeys need a secure context and a domain: https with a hostname, or localhost.
fn passkeys_possible(cfg: &Config) -> bool {
    let host_is_name = matches!(cfg.origin.host(), Some(url::Host::Domain(_)));
    host_is_name && (cfg.origin.scheme() == "https" || cfg.origin.host_str() == Some("localhost"))
}

fn time_days(d: i64) -> time::Duration {
    time::Duration::days(d)
}

fn client_ip(h: &HeaderMap) -> String {
    h.get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

fn user_agent(h: &HeaderMap) -> String {
    h.get("user-agent").and_then(|v| v.to_str().ok()).unwrap_or("").chars().take(200).collect()
}

/// Write to the audit log from a request (never fails the request over it).
async fn log(db: &Db, event: &'static str, actor: String, source: String, detail: String, status: &'static str) {
    db.with(move |c| crate::audit::note(c, crate::audit::Entry { vault_id: None, category: "security", event, actor: &actor, source: &source, detail: &detail, status }))
        .await;
}

fn device_of(h: &HeaderMap) -> String {
    let ua = user_agent(h);
    let os = if ua.contains("iPhone") { "iPhone" } else if ua.contains("iPad") { "iPad" } else if ua.contains("Mac OS X") { "Mac" } else if ua.contains("Android") { "Android" } else if ua.contains("Windows") { "Windows" } else if ua.contains("Linux") { "Linux" } else { "" };
    let br = if ua.contains("Edg/") { "Edge" } else if ua.contains("Firefox/") { "Firefox" } else if ua.contains("Chrome/") { "Chrome" } else if ua.contains("Safari/") { "Safari" } else { "Browser" };
    let ip = client_ip(h);
    let mut s = if os.is_empty() { br.to_string() } else { format!("{br} · {os}") };
    if !ip.is_empty() {
        s.push_str(&format!(" · {ip}"));
    }
    s
}

async fn new_session(db: &Db, user_id: i64, method: &'static str, h: &HeaderMap) -> ApiResult<String> {
    let token = random_token();
    let (th, ua, ip) = (hash_token(&token), user_agent(h), client_ip(h));
    db.with(move |c| {
        let t = now();
        c.execute(
            "INSERT INTO sessions (token_hash, user_id, method, user_agent, ip, created_at, last_seen_at, expires_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7)",
            params![th, user_id, method, ua, ip, t, t + SESSION_DAYS * 86400],
        )
    })
    .await?;
    Ok(token)
}

/// The signed-in user, or 401.
impl FromRequestParts<AppState> for User {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar.get(COOKIE).map(|c| c.value().to_string()).ok_or_else(ApiError::unauthorized)?;
        let th = hash_token(&token);
        let found = state
            .db
            .with(move |c| {
                let t = now();
                let row = c
                    .query_row(
                        "SELECT s.id, s.last_seen_at, u.id, u.uuid, u.username FROM sessions s JOIN users u ON u.id = s.user_id
                         WHERE s.token_hash = ?1 AND s.expires_at > ?2",
                        params![th, t],
                        |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?)),
                    )
                    .optional()?;
                if let Some((sid, seen, ..)) = &row {
                    if t - seen > 60 {
                        c.execute("UPDATE sessions SET last_seen_at = ?1 WHERE id = ?2", params![t, sid])?;
                    }
                }
                Ok::<_, rusqlite::Error>(row)
            })
            .await?;
        let (session_id, _, id, uuid, username) = found.ok_or_else(ApiError::unauthorized)?;
        Ok(User { id, uuid: Uuid::parse_str(&uuid).map_err(ApiError::internal)?, username, session_id })
    }
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/session", get(session))
        .route("/setup", post(setup))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/password", put(change_password))
        .route("/passkey/login/start", post(passkey_login_start))
        .route("/passkey/login/finish", post(passkey_login_finish))
        .route("/passkeys", get(list_passkeys))
        .route("/passkeys/register/start", post(passkey_register_start))
        .route("/passkeys/register/finish", post(passkey_register_finish))
        .route("/passkeys/{id}", put(rename_passkey).delete(delete_passkey))
        .route("/sessions", get(list_sessions))
        .route("/sessions/others", delete(end_other_sessions))
        .route("/sessions/{id}", delete(end_session))
}

#[derive(Serialize)]
struct SessionInfo {
    setup_needed: bool,
    user: Option<Value>,
    passkeys_supported_here: bool,
}

async fn session(State(s): State<AppState>, headers: HeaderMap) -> ApiResult<Json<SessionInfo>> {
    let has_user: bool = s.db.with(|c| c.query_row("SELECT EXISTS(SELECT 1 FROM users)", [], |r| r.get(0))).await?;
    let mut parts = axum::http::Request::new(()).into_parts().0;
    parts.headers = headers;
    let user = User::from_request_parts(&mut parts, &s).await.ok();
    let passkey_count = match &user {
        Some(u) => {
            let id = u.id;
            s.db.with(move |c| c.query_row("SELECT COUNT(*) FROM passkeys WHERE user_id = ?1", [id], |r| r.get::<_, i64>(0))).await?
        }
        None => 0,
    };
    Ok(Json(SessionInfo {
        setup_needed: !has_user,
        user: user.map(|u| json!({ "username": u.username, "passkeys": passkey_count })),
        passkeys_supported_here: s.auth.webauthn.is_some(),
    }))
}

#[derive(Deserialize)]
struct SetupBody {
    username: String,
    password: String,
    code: String,
}

async fn setup(State(s): State<AppState>, headers: HeaderMap, jar: CookieJar, Json(b): Json<SetupBody>) -> ApiResult<(CookieJar, Json<Value>)> {
    let ip_key = format!("setup:{}", client_ip(&headers));
    if let Some(w) = s.auth.throttle_wait(&ip_key) {
        return Err(ApiError::too_many(w));
    }
    let username = b.username.trim().to_string();
    if username.is_empty() || username.chars().count() > 40 {
        return Err(ApiError::bad("Choose a username of up to 40 characters."));
    }
    check_new_password(&b.password)?;
    let Some(code) = s.auth.read_code() else {
        return Err(ApiError::conflict("BitOne already has an account. Sign in instead."));
    };
    if plain_code(&b.code) != code {
        s.auth.fail(&ip_key);
        return Err(ApiError::forbidden("That set-up code isn't right. It's in the server log: docker compose logs api"));
    }
    let hash = hash_password(&b.password)?;
    let uuid = Uuid::new_v4().to_string();
    let user_id = s
        .db
        .with(move |c| -> ApiResult<i64> {
            let exists: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM users)", [], |r| r.get(0))?;
            if exists {
                return Err(ApiError::conflict("BitOne already has an account. Sign in instead."));
            }
            c.execute(
                "INSERT INTO users (uuid, username, password_hash, created_at) VALUES (?1, ?2, ?3, ?4)",
                params![uuid, username, hash, now()],
            )?;
            Ok(c.last_insert_rowid())
        })
        .await?;
    let _ = std::fs::remove_file(&s.auth.code_file);
    s.auth.clear(&ip_key);
    log(&s.db, "Account created", b.username.trim().to_string(), device_of(&headers), "Set up with the one-time code".into(), "ok").await;
    let token = new_session(&s.db, user_id, "password", &headers).await?;
    Ok((jar.add(s.auth.cookie(token)), Json(json!({ "ok": true }))))
}

#[derive(Deserialize)]
struct LoginBody {
    username: String,
    password: String,
}

async fn login(State(s): State<AppState>, headers: HeaderMap, jar: CookieJar, Json(b): Json<LoginBody>) -> ApiResult<(CookieJar, Json<Value>)> {
    let ip_key = format!("ip:{}", client_ip(&headers));
    let user_key = format!("user:{}", b.username.trim().to_lowercase());
    if let Some(w) = s.auth.throttle_wait(&ip_key).or_else(|| s.auth.throttle_wait(&user_key)) {
        return Err(ApiError::too_many(w));
    }
    let name = b.username.trim().to_string();
    let row = s
        .db
        .with(move |c| c.query_row("SELECT id, password_hash FROM users WHERE username = ?1", [name], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))).optional())
        .await?;
    let pw = b.password.clone();
    let ok = match &row {
        Some((_, hash)) => {
            let hash = hash.clone();
            tokio::task::spawn_blocking(move || password_ok(&pw, &hash)).await.unwrap_or(false)
        }
        None => {
            // Spend the same time as a real check so usernames can't be probed.
            let _ = tokio::task::spawn_blocking(move || hash_password(&pw)).await;
            false
        }
    };
    let Some((user_id, _)) = row.filter(|_| ok) else {
        s.auth.fail(&ip_key);
        s.auth.fail(&user_key);
        log(&s.db, "Sign-in failed", b.username.trim().chars().take(40).collect(), device_of(&headers), "Wrong username or password".into(), "alert").await;
        return Err(ApiError(axum::http::StatusCode::UNAUTHORIZED, "That username and password don't match.".into()));
    };
    s.auth.clear(&ip_key);
    s.auth.clear(&user_key);
    log(&s.db, "Signed in", b.username.trim().to_string(), device_of(&headers), "Password".into(), "ok").await;
    let token = new_session(&s.db, user_id, "password", &headers).await?;
    Ok((jar.add(s.auth.cookie(token)), Json(json!({ "ok": true }))))
}

async fn logout(State(s): State<AppState>, jar: CookieJar) -> ApiResult<(CookieJar, Json<Value>)> {
    if let Some(c) = jar.get(COOKIE) {
        let th = hash_token(c.value());
        s.db.with(move |c| c.execute("DELETE FROM sessions WHERE token_hash = ?1", [th])).await?;
    }
    Ok((jar.remove(Cookie::build(COOKIE).path("/")), Json(json!({ "ok": true }))))
}

#[derive(Deserialize)]
struct PasswordBody {
    current: String,
    new: String,
}

async fn change_password(State(s): State<AppState>, user: User, headers: HeaderMap, Json(b): Json<PasswordBody>) -> ApiResult<Json<Value>> {
    check_new_password(&b.new)?;
    let key = format!("pw:{}", user.id);
    if let Some(w) = s.auth.throttle_wait(&key) {
        return Err(ApiError::too_many(w));
    }
    let uid = user.id;
    let hash: String = s.db.with(move |c| c.query_row("SELECT password_hash FROM users WHERE id = ?1", [uid], |r| r.get(0))).await?;
    let cur = b.current.clone();
    if !tokio::task::spawn_blocking(move || password_ok(&cur, &hash)).await.unwrap_or(false) {
        s.auth.fail(&key);
        return Err(ApiError::forbidden("Your current password isn't right."));
    }
    s.auth.clear(&key);
    let new_hash = hash_password(&b.new)?;
    let sid = user.session_id;
    s.db
        .with(move |c| -> rusqlite::Result<()> {
            c.execute("UPDATE users SET password_hash = ?1 WHERE id = ?2", params![new_hash, uid])?;
            // A new password signs out everywhere else.
            c.execute("DELETE FROM sessions WHERE user_id = ?1 AND id != ?2", params![uid, sid])?;
            Ok(())
        })
        .await?;
    log(&s.db, "Password changed", user.username.clone(), device_of(&headers), "Other sessions signed out".into(), "ok").await;
    Ok(Json(json!({ "ok": true })))
}

// ---- passkeys

#[derive(Serialize)]
struct Challenge<T: Serialize> {
    challenge_id: String,
    options: T,
}

async fn passkey_register_start(State(s): State<AppState>, user: User) -> ApiResult<Json<Challenge<CreationChallengeResponse>>> {
    let uid = user.id;
    let existing: Vec<String> = s
        .db
        .with(move |c| -> rusqlite::Result<Vec<String>> {
            let mut st = c.prepare("SELECT passkey FROM passkeys WHERE user_id = ?1")?;
            st.query_map([uid], |r| r.get(0))?.collect()
        })
        .await?;
    let exclude: Vec<CredentialID> = existing
        .iter()
        .filter_map(|j| serde_json::from_str::<Passkey>(j).ok())
        .map(|p| p.cred_id().clone())
        .collect();
    let (mut options, state) = s
        .auth
        .webauthn()?
        .start_passkey_registration(user.uuid, &user.username, &user.username, Some(exclude))
        .map_err(|e| ApiError::bad(format!("Couldn't start adding a passkey: {e}")))?;
    // Sign-in picks the passkey without a username, so it must live on the authenticator.
    if let Some(sel) = options.public_key.authenticator_selection.as_mut() {
        sel.resident_key = Some(webauthn_rs_proto::ResidentKeyRequirement::Required);
        sel.require_resident_key = true;
    }
    let id = random_token();
    s.auth.pending.lock().unwrap().insert(id.clone(), Pending::Register { user_id: uid, state, expires: now() + CEREMONY_SECS });
    Ok(Json(Challenge { challenge_id: id, options }))
}

#[derive(Deserialize)]
struct RegisterFinish {
    challenge_id: String,
    name: Option<String>,
    credential: RegisterPublicKeyCredential,
}

async fn passkey_register_finish(State(s): State<AppState>, user: User, Json(b): Json<RegisterFinish>) -> ApiResult<Json<Value>> {
    let Some(Pending::Register { user_id, state, .. }) = s.auth.take_pending(&b.challenge_id) else {
        return Err(ApiError::bad("That passkey request expired. Try adding it again."));
    };
    if user_id != user.id {
        return Err(ApiError::forbidden("That passkey request belongs to someone else."));
    }
    let passkey = s
        .auth
        .webauthn()?
        .finish_passkey_registration(&b.credential, &state)
        .map_err(|e| ApiError::bad(format!("The passkey couldn't be verified: {e}")))?;
    let cred_id = URL_SAFE_NO_PAD.encode(AsRef::<[u8]>::as_ref(passkey.cred_id()));
    let json_pk = serde_json::to_string(&passkey).map_err(ApiError::internal)?;
    let name = b.name.map(|n| n.trim().chars().take(60).collect::<String>()).filter(|n| !n.is_empty()).unwrap_or_else(|| "Passkey".into());
    log(&s.db, "Passkey added", user.username.clone(), name.clone(), String::new(), "ok").await;
    let id = s
        .db
        .with(move |c| {
            c.execute(
                "INSERT INTO passkeys (user_id, cred_id, name, passkey, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![user_id, cred_id, name, json_pk, now()],
            )
            .map(|_| c.last_insert_rowid())
        })
        .await?;
    Ok(Json(json!({ "ok": true, "id": id })))
}

async fn passkey_login_start(State(s): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Challenge<RequestChallengeResponse>>> {
    let ip_key = format!("ip:{}", client_ip(&headers));
    if let Some(w) = s.auth.throttle_wait(&ip_key) {
        return Err(ApiError::too_many(w));
    }
    let (options, state) = s.auth.webauthn()?.start_discoverable_authentication().map_err(ApiError::internal)?;
    let id = random_token();
    s.auth.pending.lock().unwrap().insert(id.clone(), Pending::Login { state, expires: now() + CEREMONY_SECS });
    Ok(Json(Challenge { challenge_id: id, options }))
}

#[derive(Deserialize)]
struct LoginFinish {
    challenge_id: String,
    credential: PublicKeyCredential,
}

async fn passkey_login_finish(State(s): State<AppState>, headers: HeaderMap, jar: CookieJar, Json(b): Json<LoginFinish>) -> ApiResult<(CookieJar, Json<Value>)> {
    let ip_key = format!("ip:{}", client_ip(&headers));
    let Some(Pending::Login { state, .. }) = s.auth.take_pending(&b.challenge_id) else {
        return Err(ApiError::bad("That sign-in request expired. Try again."));
    };
    let failed = || {
        s.auth.fail(&ip_key);
        ApiError(axum::http::StatusCode::UNAUTHORIZED, "That passkey isn't registered with BitOne.".into())
    };
    let (user_uuid, raw_cred) = s.auth.webauthn()?.identify_discoverable_authentication(&b.credential).map_err(|_| failed())?;
    let cred_id = URL_SAFE_NO_PAD.encode(raw_cred);
    let uuid = user_uuid.to_string();
    let row = s
        .db
        .with(move |c| {
            c.query_row(
                "SELECT p.id, p.passkey, u.id FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.cred_id = ?1 AND u.uuid = ?2",
                params![cred_id, uuid],
                |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)),
            )
            .optional()
        })
        .await?;
    let (pk_id, pk_json, user_id) = row.ok_or_else(failed)?;
    let mut passkey: Passkey = serde_json::from_str(&pk_json).map_err(ApiError::internal)?;
    let result = s
        .auth
        .webauthn()?
        .finish_discoverable_authentication_v2(&b.credential, state, &passkey)
        .map_err(|_| failed())?;
    let changed = passkey.update_credential(&result).unwrap_or(false);
    let new_json = changed.then(|| serde_json::to_string(&passkey).ok()).flatten();
    s.db
        .with(move |c| -> rusqlite::Result<()> {
            c.execute("UPDATE passkeys SET last_used_at = ?1 WHERE id = ?2", params![now(), pk_id])?;
            if let Some(j) = new_json {
                c.execute("UPDATE passkeys SET passkey = ?1 WHERE id = ?2", params![j, pk_id])?;
            }
            Ok(())
        })
        .await?;
    s.auth.clear(&ip_key);
    let who: String = s.db.with(move |c| c.query_row("SELECT username FROM users WHERE id = ?1", [user_id], |r| r.get(0))).await.unwrap_or_default();
    log(&s.db, "Signed in", who, device_of(&headers), "Passkey".into(), "ok").await;
    let token = new_session(&s.db, user_id, "passkey", &headers).await?;
    Ok((jar.add(s.auth.cookie(token)), Json(json!({ "ok": true }))))
}

async fn list_passkeys(State(s): State<AppState>, user: User) -> ApiResult<Json<Vec<Value>>> {
    let uid = user.id;
    let rows = s
        .db
        .with(move |c| -> rusqlite::Result<Vec<Value>> {
            let mut st = c.prepare("SELECT id, name, created_at, last_used_at FROM passkeys WHERE user_id = ?1 ORDER BY created_at")?;
            st.query_map([uid], |r| {
                Ok(json!({ "id": r.get::<_, i64>(0)?, "name": r.get::<_, String>(1)?, "created_at": r.get::<_, i64>(2)?, "last_used_at": r.get::<_, Option<i64>>(3)? }))
            })?
            .collect()
        })
        .await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct RenameBody {
    name: String,
}

async fn rename_passkey(State(s): State<AppState>, user: User, Path(id): Path<i64>, Json(b): Json<RenameBody>) -> ApiResult<Json<Value>> {
    let name: String = b.name.trim().chars().take(60).collect();
    if name.is_empty() {
        return Err(ApiError::bad("Give the passkey a name."));
    }
    let uid = user.id;
    let n = s.db.with(move |c| c.execute("UPDATE passkeys SET name = ?1 WHERE id = ?2 AND user_id = ?3", params![name, id, uid])).await?;
    if n == 0 {
        return Err(ApiError::not_found());
    }
    Ok(Json(json!({ "ok": true })))
}

async fn delete_passkey(State(s): State<AppState>, user: User, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    // The password can't be removed, so removing every passkey still leaves a way in.
    let uid = user.id;
    let name: Option<String> = s.db.with(move |c| c.query_row("SELECT name FROM passkeys WHERE id = ?1 AND user_id = ?2", params![id, uid], |r| r.get(0)).optional()).await?;
    let Some(name) = name else { return Err(ApiError::not_found()) };
    s.db.with(move |c| c.execute("DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2", params![id, uid])).await?;
    log(&s.db, "Passkey removed", user.username.clone(), name, String::new(), "info").await;
    Ok(Json(json!({ "ok": true })))
}

// ---- sessions

async fn list_sessions(State(s): State<AppState>, user: User) -> ApiResult<Json<Vec<Value>>> {
    let (uid, sid) = (user.id, user.session_id);
    let rows = s
        .db
        .with(move |c| -> rusqlite::Result<Vec<Value>> {
            let mut st = c.prepare(
                "SELECT id, method, user_agent, ip, created_at, last_seen_at FROM sessions
                 WHERE user_id = ?1 AND expires_at > ?2 ORDER BY last_seen_at DESC",
            )?;
            st.query_map(params![uid, now()], |r| {
                let id: i64 = r.get(0)?;
                Ok(json!({
                    "id": id, "method": r.get::<_, String>(1)?, "user_agent": r.get::<_, String>(2)?, "ip": r.get::<_, String>(3)?,
                    "created_at": r.get::<_, i64>(4)?, "last_seen_at": r.get::<_, i64>(5)?, "current": id == sid,
                }))
            })?
            .collect()
        })
        .await?;
    Ok(Json(rows))
}

async fn end_session(State(s): State<AppState>, user: User, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let uid = user.id;
    s.db.with(move |c| c.execute("DELETE FROM sessions WHERE id = ?1 AND user_id = ?2", params![id, uid])).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn end_other_sessions(State(s): State<AppState>, user: User) -> ApiResult<Json<Value>> {
    let (uid, sid) = (user.id, user.session_id);
    let n = s.db.with(move |c| c.execute("DELETE FROM sessions WHERE user_id = ?1 AND id != ?2", params![uid, sid])).await?;
    if n > 0 {
        log(&s.db, "Signed out other devices", user.username.clone(), "Settings".into(), format!("{n} session{}", if n == 1 { "" } else { "s" }), "info").await;
    }
    Ok(Json(json!({ "ok": true, "ended": n })))
}

pub fn shared(cfg: &Config) -> Arc<Auth> {
    Arc::new(Auth::new(cfg))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg(origin: &str) -> Config {
        let mut c = Config::from_env();
        c.origin = url::Url::parse(origin).unwrap();
        c.rp_id = c.origin.host_str().unwrap().to_string();
        c
    }

    #[test]
    fn passkeys_only_where_browsers_allow_them() {
        assert!(Auth::new(&cfg("http://localhost:3000")).webauthn.is_some());
        assert!(Auth::new(&cfg("https://bitone.home.example")).webauthn.is_some());
        // A plain IP, or http on a hostname: BitOne still starts, password only.
        assert!(Auth::new(&cfg("http://192.168.1.50:3000")).webauthn.is_none());
        assert!(Auth::new(&cfg("http://bitone.lan:3000")).webauthn.is_none());
    }

    #[test]
    fn codes_ignore_dashes_and_case() {
        assert_eq!(plain_code("abcd-ef23"), "ABCDEF23");
    }

    #[test]
    fn passwords_round_trip() {
        let h = hash_password("correct horse battery").unwrap();
        assert!(password_ok("correct horse battery", &h));
        assert!(!password_ok("wrong", &h));
    }
}
