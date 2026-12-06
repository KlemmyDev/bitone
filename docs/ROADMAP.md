# BitOne roadmap: from sample data to real data

Decided with the owner on 2026-12-05. Each phase leaves BitOne working on **real data only**: anything not built yet shows an honest empty state, never made-up numbers.

| Decision | Choice |
| --- | --- |
| Chain data | Configurable in Settings: your own node, or public mempool.space, or own node with mempool.space as fallback |
| Hardware wallets | Direct connect only: Trezor and Ledger in the browser (WebUSB/WebHID; needs the https address). Watch-only: BitOne stores the account xpub/descriptor, never keys |
| Exchanges | Coinbase, Kraken, Swyftx. Read-only API keys, encrypted at rest |
| Sweeps | Alerts first: BitOne says when a sweep is due and you do it. Real withdrawals are a later phase |

## Phase 1: foundations (no sample data) ✓ beta.3
- Delete `sample.rs` and the made-up history generator.
- SQLite tables for vaults, wallets, exchange accounts, address book, policies, balance snapshots and a hash-chained audit log.
- First run after setup: create your first vault. Vault picker lists real vaults; create, rename, delete (when empty).
- Overview, score and alerts computed from what's actually there. The security score's six factors are real checks (exposure, devices, seed-backup attestations, key permissions, address controls, account security).
- Audit log records real events (sign-ins, passkeys, password, vaults, policies, addresses, updates, settings), each hashed with the one before it; Settings can verify the chain.
- Address book: add a bitcoin address (validated), 48-hour time-lock before it's trusted.
- Policies: rules saved for real and shown as Protections; on/off toggles persist.
- Settings › Bitcoin network: source (own / public / own with fallback), the node's address, Test connection.

## Phase 2: hardware wallets ✓
- Connect flow does it for real: Trezor Connect and Ledger (WebHID, `@ledgerhq/ledger-bitcoin`) export the account xpub and master fingerprint after you approve it on the device. Native SegWit, Taproot, Nested SegWit, Legacy; any account number.
- The API (`wallets.rs`) builds a watch-only descriptor and syncs it with BDK every 10 minutes (and on demand) from the chosen source, with fallback: balance, pending, transactions, next unused receive address. Daily balances are rebuilt from transactions, so History reaches back to the first one.
- Show a receive address on the device's screen to check it; record seed-backup checks.
- Public mode: mempool.space, then blockstream.info when it stalls (40 s per request, a stalled server rests for 30 min). One request at a time, a BitOne user agent. Syncs are incremental (saved BDK state, used addresses + 20) with a full rescan daily.

## Phase 3: exchanges ✓
- Coinbase (CDP API key, ES256 JWT per request; ECDSA keys only, Advanced Trade doesn't take Ed25519), Kraken (HMAC-SHA512 `API-Sign`, `BalanceEx`), Swyftx (API key → access token with scopes, `/user/balance/`). Bitcoin balance and what's on hold; synced with wallets every 10 minutes and on demand.
- Permission checks that can't trade or withdraw: Coinbase `key_permissions`; Kraken `WithdrawMethods` and `AddOrder` with `validate=true`; Swyftx's scope list. A key that can trade or withdraw raises a critical alert and costs score.
- Keys encrypted with XChaCha20-Poly1305 under `BITONE_SECRET` from `.env` (install.sh generates it), never stored in plain text or in the database's key. A key is checked with the exchange before it's saved.
- Unconfirmed until tried with real keys: Kraken's exact BTC earn suffixes and the validate-order permission error; Swyftx balance fields beyond `availableBalance`.

## Phase 4: prices, policies and alerts
- AUD price (exchange tickers) for ≈ A$ values.
- Policies evaluated on each sync: exposure cap, sweep threshold, large-move alerts. Alerts raised and resolved for real; notification channels.

## Phase 5: real sweeps (later)
- Exchange keys allowed to withdraw only to whitelisted addresses, destination shown on the device, explicit confirmation, every step in the audit log.
