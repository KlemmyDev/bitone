use axum::{Json, http::StatusCode, response::{IntoResponse, Response}};
use serde_json::json;

/// An error the web app can show: a status and a plain-English `detail`.
#[derive(Debug)]
pub struct ApiError(pub StatusCode, pub String);

impl ApiError {
    pub fn bad(msg: impl Into<String>) -> Self { Self(StatusCode::BAD_REQUEST, msg.into()) }
    pub fn unauthorized() -> Self { Self(StatusCode::UNAUTHORIZED, "Sign in to continue.".into()) }
    pub fn forbidden(msg: impl Into<String>) -> Self { Self(StatusCode::FORBIDDEN, msg.into()) }
    pub fn not_found() -> Self { Self(StatusCode::NOT_FOUND, "Not found.".into()) }
    pub fn conflict(msg: impl Into<String>) -> Self { Self(StatusCode::CONFLICT, msg.into()) }
    pub fn too_many(secs: i64) -> Self {
        Self(StatusCode::TOO_MANY_REQUESTS, format!("Too many tries. Wait {secs} seconds and try again."))
    }
    pub fn internal(e: impl std::fmt::Display) -> Self {
        tracing::error!("internal error: {e}");
        Self(StatusCode::INTERNAL_SERVER_ERROR, "Something went wrong on the server. Check its logs.".into())
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "detail": self.1 }))).into_response()
    }
}

impl From<rusqlite::Error> for ApiError {
    fn from(e: rusqlite::Error) -> Self { Self::internal(e) }
}

pub type ApiResult<T> = Result<T, ApiError>;
