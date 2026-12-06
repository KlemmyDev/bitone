mod audit;
mod auth;
mod chain;
mod clock;
mod config;
mod db;
mod error;
mod exchanges;
mod models;
mod providers;
mod secrets;
mod updates;
mod vaults;
mod wallets;

use std::{net::SocketAddr, sync::Arc};

use axum::{
    Json, Router,
    extract::{Request, State},
    http::{Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

use auth::{Auth, User};
use config::Config;
use db::Db;
use updates::Updates;

#[derive(Clone)]
pub struct AppState {
    pub cfg: Arc<Config>,
    pub db: Db,
    pub auth: Arc<Auth>,
    pub updates: Arc<Updates>,
    /// One wallet sync at a time (background and on demand), to go easy on the chain source.
    pub sync_lock: Arc<tokio::sync::Mutex<()>>,
    pub secrets: secrets::Secrets,
}

fn main() {
    // The local time zone can only be read safely before any threads start.
    clock::init();
    tokio::runtime::Builder::new_multi_thread().enable_all().build().expect("tokio runtime").block_on(run());
}

async fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "bitone_api=info,tower_http=info".into()))
        .init();

    let cfg = Config::from_env();
    let db = Db::open(&cfg.data_dir.join("bitone.db")).expect("open data/bitone.db");
    let state = AppState { auth: auth::shared(&cfg), updates: Updates::new(&cfg), cfg: Arc::new(cfg.clone()), db, sync_lock: Arc::default(), secrets: secrets::Secrets::load(&cfg.data_dir) };
    state.auth.announce_setup_code(&state.db).await;
    state.updates.spawn_checker();
    wallets::spawn_syncer(state.db.clone(), state.sync_lock.clone(), state.secrets.clone());

    let addr = SocketAddr::new(cfg.bind, cfg.port);
    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind API port");
    tracing::info!(
        "bitone-api {} ({}) listening on http://{addr}, origin {}",
        cfg.version,
        if cfg.commit.is_empty() { "local build" } else { &cfg.commit[..cfg.commit.len().min(7)] },
        cfg.origin
    );
    axum::serve(listener, app(state)).await.expect("server error");
}

fn app(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/version", get(version))
        .route("/api/audit/verify", get(verify_audit))
        .nest("/api/vaults", vaults::routes().merge(wallets::routes()).merge(exchanges::routes()))
        .nest("/api/settings/chain", chain::routes())
        .nest("/api/auth", auth::routes())
        .nest("/api/updates", updates::routes())
        .layer(middleware::from_fn_with_state(state.clone(), same_origin))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

/// Refuse changes (non-GET) that don't come from BitOne's own pages: a CSRF guard on top of
/// the SameSite=Lax cookie. Browsers always send Origin on these requests.
async fn same_origin(State(s): State<AppState>, req: Request, next: Next) -> Response {
    if matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS) {
        return next.run(req).await;
    }
    let ok = match req.headers().get(header::ORIGIN).and_then(|o| o.to_str().ok()) {
        Some(origin) => {
            let want = s.cfg.origin.origin().ascii_serialization();
            origin == want
                // Local development: any localhost port.
                || (s.cfg.rp_id == "localhost" && url::Url::parse(origin).ok().is_some_and(|u| u.host_str() == Some("localhost")))
        }
        // No Origin: not a browser (curl, server-side calls). Cookies still decide who it is.
        None => true,
    };
    if ok {
        next.run(req).await
    } else {
        (StatusCode::FORBIDDEN, Json(serde_json::json!({ "detail": format!("Open BitOne at {} to make changes.", s.cfg.origin) }))).into_response()
    }
}

async fn health() -> &'static str {
    "ok"
}

async fn version(State(s): State<AppState>) -> Json<serde_json::Value> {
    Json(serde_json::json!({ "version": s.cfg.version, "commit": s.cfg.commit }))
}

async fn verify_audit(State(s): State<AppState>, _u: User) -> Result<Json<audit::Verified>, error::ApiError> {
    Ok(Json(s.db.with(|c| audit::verify(c)).await?))
}
