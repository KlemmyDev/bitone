mod auth;
mod config;
mod db;
mod error;
mod history;
mod models;
mod sample;
mod updates;

use std::{net::SocketAddr, sync::Arc};

use axum::{
    Json, Router,
    extract::{Path, Request, State},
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
use models::{Overview, VaultSummary};
use updates::Updates;

#[derive(Clone)]
pub struct AppState {
    pub cfg: Arc<Config>,
    pub db: Db,
    pub auth: Arc<Auth>,
    pub updates: Arc<Updates>,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "bitone_api=info,tower_http=info".into()))
        .init();

    let cfg = Config::from_env();
    let db = Db::open(&cfg.data_dir.join("bitone.db")).expect("open data/bitone.db");
    let state = AppState { auth: auth::shared(&cfg), updates: Updates::new(&cfg), cfg: Arc::new(cfg.clone()), db };
    state.auth.announce_setup_code(&state.db).await;
    state.updates.spawn_checker();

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
        .route("/api/vaults", get(list_vaults))
        .route("/api/vaults/{id}/overview", get(vault_overview))
        .route("/api/vaults/{id}/history", get(vault_history))
        .route("/api/vaults/{id}/{page}", get(vault_page))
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

async fn list_vaults(_u: User) -> Json<Vec<VaultSummary>> {
    Json(sample::vaults())
}

async fn vault_overview(_u: User, Path(id): Path<String>) -> Result<Json<Overview>, StatusCode> {
    sample::overview(&id).map(Json).ok_or(StatusCode::NOT_FOUND)
}

async fn vault_history(_u: User, Path(id): Path<String>) -> Result<Json<history::History>, StatusCode> {
    let o = sample::overview(&id).ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(history::sample(o.total_sats)))
}

/// Audit, alerts, devices, exchanges, addresses.
async fn vault_page(_u: User, Path((id, page)): Path<(String, String)>) -> Result<Json<serde_json::Value>, StatusCode> {
    sample::page(&id, &page).map(Json).ok_or(StatusCode::NOT_FOUND)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sources_add_up_to_total() {
        let o = sample::overview("family").unwrap();
        let sum: u64 = o.sources.iter().map(|s| s.balance_sats).sum();
        assert_eq!(sum, o.total_sats);
    }

    #[test]
    fn history_ends_at_vault_total() {
        let o = sample::overview("family").unwrap();
        let h = history::sample(o.total_sats);
        assert_eq!(h.self_sats.len(), history::DAYS);
        let last = h.self_sats[history::DAYS - 1] + h.exchange_sats[history::DAYS - 1];
        assert!(last.abs_diff(o.total_sats) <= 2, "{last} vs {}", o.total_sats);
    }

    #[test]
    fn pages_exist() {
        for p in ["audit", "alerts", "devices", "exchanges", "addresses"] {
            assert!(sample::page("family", p).is_some(), "{p}");
        }
        assert!(sample::page("family", "nope").is_none());
    }

    #[test]
    fn score_is_sum_of_factors() {
        let o = sample::overview("family").unwrap();
        let sum: u32 = o.security.factors.iter().map(|f| f.earned as u32).sum();
        let max: u32 = o.security.factors.iter().map(|f| f.max as u32).sum();
        assert_eq!(sum, o.security.score as u32);
        assert_eq!(max, 100);
        assert_eq!(*o.spark_30d_sats.last().unwrap(), o.total_sats);
    }

    #[test]
    fn unknown_vault_is_none() {
        assert!(sample::overview("nope").is_none());
    }
}
