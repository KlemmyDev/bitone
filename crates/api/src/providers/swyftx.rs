//! Swyftx, read-only. The API key is exchanged for an access token (`POST /auth/refresh/`), which comes back with the
//! key's scopes; the balance needs `app.account.balance`. Trading is `app.orders.create` (and dust or recurring
//! orders); withdrawing is `app.funds.withdraw`.

use serde_json::{Value, json};

use crate::exchanges::{Credentials, Fetched, btc_to_sats, http};

const BASE: &str = "https://api.swyftx.com.au";

fn err_text(v: &Value) -> String {
    v["error"]["message"].as_str().or(v["error"]["error"].as_str()).or(v["error"].as_str()).unwrap_or("").to_string()
}

/// (can_trade, can_withdraw) from the key's scopes.
pub fn scope_permissions(scope: &str) -> (bool, bool) {
    let has = |s: &str| scope.split_whitespace().any(|x| x == s);
    (has("app.orders.create") || has("app.orders.dust") || has("app.recurring-orders.create"), has("app.funds.withdraw"))
}

async fn bitcoin_asset_id(client: &reqwest::Client) -> Result<String, String> {
    let v: Value = client.get(format!("{BASE}/markets/assets/")).send().await.map_err(|_| "couldn't reach Swyftx".to_string())?.json().await.map_err(|_| "Swyftx sent something unexpected".to_string())?;
    v.as_array()
        .into_iter()
        .flatten()
        .find(|a| a["code"] == "BTC")
        .map(|a| match &a["id"] {
            Value::String(s) => s.clone(),
            other => other.to_string(),
        })
        .ok_or_else(|| "Swyftx didn't list bitcoin".to_string())
}

pub async fn fetch(creds: &Credentials) -> Result<Fetched, String> {
    let client = http();
    let res = client
        .post(format!("{BASE}/auth/refresh/"))
        .json(&json!({ "apiKey": creds.key.trim() }))
        .send()
        .await
        .map_err(|e| if e.is_timeout() { "Swyftx took too long to answer".to_string() } else { "couldn't reach Swyftx".to_string() })?;
    let status = res.status();
    let v: Value = res.json().await.unwrap_or(Value::Null);
    let Some(token) = v["accessToken"].as_str().filter(|_| status.is_success()) else {
        let m = err_text(&v);
        return Err(if status.as_u16() == 401 || status.as_u16() == 400 { "the API key isn't valid (or was revoked)".into() } else { format!("Swyftx answered {status}{}", if m.is_empty() { String::new() } else { format!(": {m}") }) });
    };
    let scope = v["scope"].as_str().unwrap_or("").to_string();
    if !scope.is_empty() && !scope.split_whitespace().any(|s| s == "app.account.balance") {
        return Err("the key can't read balances. Give it the account balance permission".into());
    }

    let btc_id = bitcoin_asset_id(&client).await?;
    let bal = client.get(format!("{BASE}/user/balance/")).bearer_auth(token).send().await.map_err(|_| "couldn't reach Swyftx".to_string())?;
    let bstatus = bal.status();
    let bv: Value = bal.json().await.unwrap_or(Value::Null);
    // Done with this token either way.
    let _ = client.post(format!("{BASE}/auth/logout/")).bearer_auth(token).send().await;
    if !bstatus.is_success() {
        return Err(format!("Swyftx didn't return the balance ({bstatus}{})", { let m = err_text(&bv); if m.is_empty() { String::new() } else { format!(": {m}") } }));
    }
    let btc = bv
        .as_array()
        .into_iter()
        .flatten()
        .find(|a| match &a["assetId"] {
            Value::String(s) => *s == btc_id,
            other => other.to_string() == btc_id,
        })
        .map(|a| match &a["availableBalance"] {
            Value::String(s) => btc_to_sats(s).unwrap_or(0),
            Value::Number(n) => btc_to_sats(&n.to_string()).unwrap_or(0),
            _ => 0,
        })
        .unwrap_or(0);
    let (trade, withdraw) = scope_permissions(&scope);
    let known = !scope.is_empty();
    Ok(Fetched { btc_sats: btc, held_sats: 0, can_trade: known.then_some(trade), can_withdraw: known.then_some(withdraw) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scopes() {
        assert_eq!(scope_permissions("app.account.read app.account.balance"), (false, false));
        assert_eq!(scope_permissions("app.account.balance app.orders.create"), (true, false));
        assert_eq!(scope_permissions("app.account.balance app.funds.withdraw"), (false, true));
        assert_eq!(scope_permissions("app.funds.withdrawal-limit app.funds.read"), (false, false));
    }
}
