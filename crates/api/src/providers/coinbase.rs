//! Coinbase Advanced Trade API with a CDP API key, read-only.
//!
//! Each request carries a fresh JWT (ES256), signed with the key's EC private key: header {alg ES256, kid: key name,
//! nonce, typ JWT}, claims {sub: key name, iss "cdp", nbf, exp = nbf + 120, uri "GET api.coinbase.com/<path>"}.
//! Advanced Trade only takes ECDSA keys, not Ed25519.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use p256::ecdsa::{Signature, SigningKey, signature::Signer};
use serde_json::{Value, json};

use crate::exchanges::{Credentials, Fetched, btc_to_sats, http};

const HOST: &str = "api.coinbase.com";

fn signing_key(pem: &str) -> Result<SigningKey, String> {
    // Keys pasted from the downloaded JSON often have literal "\n" instead of line breaks.
    let pem = pem.trim().trim_matches('"').replace("\\n", "\n");
    if !pem.contains("BEGIN EC PRIVATE KEY") {
        return Err(if pem.contains("BEGIN") {
            "that private key isn't an EC key. Create the key with the ECDSA signature algorithm".into()
        } else {
            "that private key isn't in the right format: paste the whole -----BEGIN EC PRIVATE KEY----- block. If you made an Ed25519 key, create a new one with ECDSA".into()
        });
    }
    let secret = p256::SecretKey::from_sec1_pem(&pem).map_err(|_| "the private key couldn't be read".to_string())?;
    Ok(SigningKey::from(&secret))
}

pub fn jwt(key_name: &str, key: &SigningKey, method: &str, path: &str, now: i64) -> String {
    let header = json!({ "alg": "ES256", "kid": key_name, "nonce": hex::encode(rand::random::<[u8; 16]>()), "typ": "JWT" });
    let claims = json!({ "sub": key_name, "iss": "cdp", "nbf": now, "exp": now + 120, "uri": format!("{method} {HOST}{path}") });
    let signing_input = format!("{}.{}", URL_SAFE_NO_PAD.encode(header.to_string()), URL_SAFE_NO_PAD.encode(claims.to_string()));
    let sig: Signature = key.sign(signing_input.as_bytes());
    format!("{signing_input}.{}", URL_SAFE_NO_PAD.encode(sig.to_bytes()))
}

async fn get(client: &reqwest::Client, creds: &Credentials, key: &SigningKey, path: &str, query: &str) -> Result<Value, String> {
    let token = jwt(creds.key.trim(), key, "GET", path, crate::db::now());
    let url = if query.is_empty() { format!("https://{HOST}{path}") } else { format!("https://{HOST}{path}?{query}") };
    let res = client.get(url).bearer_auth(token).send().await.map_err(|e| if e.is_timeout() { "Coinbase took too long to answer".to_string() } else { "couldn't reach Coinbase".to_string() })?;
    let status = res.status();
    let v: Value = res.json().await.unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(v);
    }
    let msg = v["message"].as_str().or(v["error"].as_str()).unwrap_or("").to_string();
    Err(match status.as_u16() {
        401 => "check the key name (organizations/…/apiKeys/…) and that the private key belongs to it, and that it's an ECDSA key".into(),
        403 => format!("the key isn't allowed to view accounts{}", if msg.is_empty() { String::new() } else { format!(" ({msg})") }),
        429 => "Coinbase's rate limit was reached; BitOne will try again later".into(),
        s => format!("Coinbase answered {s}{}", if msg.is_empty() { String::new() } else { format!(": {msg}") }),
    })
}

pub async fn fetch(creds: &Credentials) -> Result<Fetched, String> {
    if !creds.key.trim().starts_with("organizations/") {
        return Err("the key name should look like organizations/…/apiKeys/…".into());
    }
    let key = signing_key(&creds.secret)?;
    let client = http();
    let (mut total, mut held, mut cursor) = (0i64, 0i64, String::new());
    for _page in 0..20 {
        let q = if cursor.is_empty() { "limit=250".to_string() } else { format!("limit=250&cursor={cursor}") };
        let v = get(&client, creds, &key, "/api/v3/brokerage/accounts", &q).await?;
        for a in v["accounts"].as_array().into_iter().flatten().filter(|a| a["currency"] == "BTC") {
            let avail = btc_to_sats(a["available_balance"]["value"].as_str().unwrap_or("0")).unwrap_or(0);
            let hold = btc_to_sats(a["hold"]["value"].as_str().unwrap_or("0")).unwrap_or(0);
            total += avail + hold;
            held += hold;
        }
        if v["has_next"].as_bool() != Some(true) {
            break;
        }
        cursor = v["cursor"].as_str().unwrap_or("").to_string();
        if cursor.is_empty() {
            break;
        }
    }
    let perms = get(&client, creds, &key, "/api/v3/brokerage/key_permissions", "").await.ok();
    let can_trade = perms.as_ref().and_then(|p| p["can_trade"].as_bool());
    let can_withdraw = perms.as_ref().and_then(|p| p["can_transfer"].as_bool());
    Ok(Fetched { btc_sats: total, held_sats: held, can_trade, can_withdraw })
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::{VerifyingKey, signature::Verifier};

    #[test]
    fn jwt_is_es256_and_verifies() {
        let sk = SigningKey::from(p256::SecretKey::from_slice(&[7u8; 32]).unwrap());
        let t = jwt("organizations/o/apiKeys/k", &sk, "GET", "/api/v3/brokerage/accounts", 1_800_000_000);
        let parts: Vec<&str> = t.split('.').collect();
        assert_eq!(parts.len(), 3);
        let header: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(parts[0]).unwrap()).unwrap();
        let claims: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(parts[1]).unwrap()).unwrap();
        assert_eq!(header["alg"], "ES256");
        assert_eq!(header["kid"], "organizations/o/apiKeys/k");
        assert_eq!(claims["iss"], "cdp");
        assert_eq!(claims["exp"], 1_800_000_120i64);
        assert_eq!(claims["uri"], "GET api.coinbase.com/api/v3/brokerage/accounts");
        let sig = Signature::from_slice(&URL_SAFE_NO_PAD.decode(parts[2]).unwrap()).unwrap();
        VerifyingKey::from(&sk).verify(format!("{}.{}", parts[0], parts[1]).as_bytes(), &sig).unwrap();
    }

    #[test]
    fn rejects_non_ec_keys() {
        assert!(signing_key("not a key").unwrap_err().contains("ECDSA"));
        assert!(signing_key("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----").unwrap_err().contains("ECDSA"));
    }
}
