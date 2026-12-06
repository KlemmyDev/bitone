//! Kraken spot REST API, read-only.
//!
//! Private calls are POSTs to `https://api.kraken.com/0/private/<Method>` with an urlencoded body containing a
//! nonce, and two headers: `API-Key`, and `API-Sign` = base64(HMAC-SHA512(base64-decoded secret, path + SHA-256(nonce
//! + body))).

use base64::{Engine, engine::general_purpose::STANDARD};
use hmac::{Hmac, KeyInit, Mac};
use serde_json::Value;
use sha2::{Digest, Sha256, Sha512};

use crate::exchanges::{Credentials, Fetched, btc_to_sats, http};

const BASE: &str = "https://api.kraken.com";

fn nonce() -> String {
    // Microseconds: always increasing for one key, as Kraken requires.
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_micros().to_string()).unwrap_or_default()
}

pub fn sign(path: &str, nonce: &str, body: &str, secret_b64: &str) -> Result<String, String> {
    let secret = STANDARD.decode(secret_b64.trim()).map_err(|_| "the private key isn't valid (it should be the long base64 text Kraken shows once)".to_string())?;
    let mut sha = Sha256::new();
    sha.update(nonce.as_bytes());
    sha.update(body.as_bytes());
    let digest = sha.finalize();
    let mut mac = Hmac::<Sha512>::new_from_slice(&secret).map_err(|e| e.to_string())?;
    mac.update(path.as_bytes());
    mac.update(&digest);
    Ok(STANDARD.encode(mac.finalize().into_bytes()))
}

/// Call a private method. Returns Kraken's `result`, or its error strings.
async fn private(client: &reqwest::Client, creds: &Credentials, method: &str, extra: &[(&str, &str)]) -> Result<Value, Vec<String>> {
    let path = format!("/0/private/{method}");
    let n = nonce();
    let mut form: Vec<(&str, &str)> = vec![("nonce", n.as_str())];
    form.extend_from_slice(extra);
    let body = serde_urlencoded::to_string(&form).map_err(|e| vec![e.to_string()])?;
    let sig = sign(&path, &n, &body, &creds.secret).map_err(|e| vec![e])?;
    let res = client
        .post(format!("{BASE}{path}"))
        .header("API-Key", creds.key.trim())
        .header("API-Sign", sig)
        .header("Content-Type", "application/x-www-form-urlencoded; charset=utf-8")
        .body(body)
        .send()
        .await
        .map_err(|e| vec![if e.is_timeout() { "Kraken took too long to answer".into() } else { "couldn't reach Kraken".into() }])?;
    let v: Value = res.json().await.map_err(|_| vec!["Kraken sent something unexpected".to_string()])?;
    let errors: Vec<String> = v["error"].as_array().map(|a| a.iter().filter_map(|e| e.as_str().map(String::from)).collect()).unwrap_or_default();
    if errors.is_empty() { Ok(v["result"].clone()) } else { Err(errors) }
}

fn friendly(errors: &[String]) -> String {
    let e = errors.join(", ");
    if e.contains("Invalid key") {
        "the API key isn't valid".into()
    } else if e.contains("Invalid signature") {
        "the private key doesn't match the API key".into()
    } else if e.contains("Invalid nonce") {
        "Kraken rejected the request's nonce (if this key is used elsewhere too, give BitOne its own key)".into()
    } else if e.contains("Permission denied") {
        "the key doesn't have permission to query funds (turn on Query Funds)".into()
    } else if e.contains("Rate limit") || e.contains("Too many requests") {
        "Kraken's rate limit was reached; BitOne will try again later".into()
    } else {
        e
    }
}

/// Bitcoin balance keys: XXBT (spot), and earn/staking variants with a suffix (XBT.F, XBT.M, XBT.B, …).
pub fn is_btc(asset: &str) -> bool {
    matches!(asset.split('.').next(), Some("XXBT" | "XBT" | "BTC"))
}

pub async fn fetch(creds: &Credentials) -> Result<Fetched, String> {
    let client = http();
    // BalanceEx gives the balance and what's held in open orders, per asset.
    let bal = private(&client, creds, "BalanceEx", &[]).await.map_err(|e| friendly(&e))?;
    let (mut total, mut held) = (0i64, 0i64);
    if let Some(obj) = bal.as_object() {
        for (asset, v) in obj.iter().filter(|(a, _)| is_btc(a)) {
            let amount = btc_to_sats(v["balance"].as_str().unwrap_or("0")).unwrap_or(0);
            let hold = btc_to_sats(v["hold_trade"].as_str().unwrap_or("0")).unwrap_or(0);
            total += amount;
            // Earn/staking balances aren't free to withdraw straight away either.
            held += if asset == "XXBT" || asset == "XBT" { hold } else { amount };
        }
    }
    let (can_trade, can_withdraw) = permissions(&client, creds).await;
    Ok(Fetched { btc_sats: total, held_sats: held, can_trade, can_withdraw })
}

/// Whether the key can trade or withdraw, asked in ways that can't do either:
/// - withdraw: WithdrawMethods only lists methods, and needs the Withdraw Funds permission;
/// - trade: AddOrder with validate=true is checked but never sent to the matching engine (Kraken's docs), and
///   needs the Create & Modify Orders permission. A key without it gets "Permission denied" before anything else.
async fn permissions(client: &reqwest::Client, creds: &Credentials) -> (Option<bool>, Option<bool>) {
    let verdict = |r: Result<Value, Vec<String>>| match r {
        Ok(_) => Some(true),
        Err(e) if e.iter().any(|x| x.contains("Permission denied") || x.contains("Invalid permissions")) => Some(false),
        // Any other refusal (e.g. the validated order's price) means the permission check passed.
        Err(e) if e.iter().any(|x| x.starts_with("EOrder") || x.starts_with("EGeneral:Invalid arguments")) => Some(true),
        Err(_) => None,
    };
    let withdraw = verdict(private(client, creds, "WithdrawMethods", &[("asset", "XBT")]).await);
    let trade = verdict(
        private(client, creds, "AddOrder", &[("ordertype", "limit"), ("type", "buy"), ("pair", "XBTUSD"), ("volume", "0.0001"), ("price", "1"), ("validate", "true")]).await,
    );
    (trade, withdraw)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signature_matches_krakens_documented_example() {
        // From Kraken's REST authentication docs.
        let secret = "kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==";
        let nonce = "1616492376594";
        let body = "nonce=1616492376594&ordertype=limit&pair=XBTUSD&price=37500&type=buy&volume=1.25";
        let sig = sign("/0/private/AddOrder", nonce, body, secret).unwrap();
        assert_eq!(sig, "4/dpxb3iT4tp/ZCVEwSnEsLxx0bqyhLpdfOpc6fn7OR8+UClSV5n9E6aSS8MPtnRfp32bAb0nmbRn6H8ndwLUQ==");
    }

    #[test]
    fn bitcoin_assets() {
        assert!(is_btc("XXBT") && is_btc("XBT.F") && is_btc("XBT.M"));
        assert!(!is_btc("XETH") && !is_btc("ZUSD"));
    }
}
