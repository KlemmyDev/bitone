# BitOne

Bitcoin self-custody dashboard: Next.js web app (`apps/web`) + Rust axum API (`crates/api`).

- Amounts are always integer **satoshis** in the API and in TS types. Format only at render time with `apps/web/src/lib/format.ts` (exact, no floats).
- `apps/web/src/lib/api.ts` types mirror `crates/api/src/models.rs`. Change both together.
- The web app uses Next.js 16 with `cacheComponents` on: anything that awaits `params` or fetches uncached data must sit inside `<Suspense>`. See `apps/web/AGENTS.md` and the bundled docs in `apps/web/node_modules/next/dist/docs/`.
- Visual design follows the Vault Pro direction: tokens live in `apps/web/src/app/globals.css` (`@theme`). Dark only. Inter Tight body, JetBrains Mono numbers and caps labels, Sora for the wordmark, bitcoin orange `#F7931A` accent.
- Security stance: BitOne only reads public keys (xpubs/descriptors); seeds never touch it. Signing happens on the hardware device. Never add code that handles seeds or private keys.
- **No sample data.** Everything comes from SQLite (`crates/api/src/db.rs` migrations; `vaults.rs` for vaults, overview, score, alerts, addresses, policies; `audit.rs` for the hash-chained log; `chain.rs` for the Bitcoin network setting). What isn't built yet shows an honest empty state. Plan: `docs/ROADMAP.md` (phases 1–3 done; next is prices and policy checks).
- **Exchanges** (`crates/api/src/exchanges.rs`, `providers/{coinbase,kraken,swyftx}.rs`): read-only keys, encrypted with `secrets.rs` (`BITONE_SECRET`). Never add calls that place orders or withdrawals; permission probes must be side-effect free (Kraken `validate=true`).
- **Wallets** (`crates/api/src/wallets.rs`, `apps/web/src/lib/devices.ts`): watch-only. The browser gets the account xpub + master fingerprint from Trezor Connect or Ledger (WebHID); the API turns it into a descriptor and syncs with BDK (Esplora or Electrum per Settings, one sync at a time via `sync_lock`). Never handle private keys or seeds. Test with the public BIP-84/86 test-vector xpubs (`abandon … about`), not real wallets, and keep public servers gentle.
- Record security-relevant actions with `audit::note` inside the same `Db::with` call as the change.
- Pages live in `apps/web/src/app/vaults/[id]/<page>/page.tsx` (thin server wrappers) with UI in `apps/web/src/components/pages/`. Sweep is an alerts-first guide (no automated withdrawals).
- Exchange logos (`components/ExchangeLogo.tsx`) are stylized after the real brands. OK because BitOne is internal-only; don't ship them publicly without checking brand guidelines.

- **Auth** (`crates/api/src/auth.rs`): one household account. First run needs the set-up code from the log (`data/setup-code`). Passkeys (webauthn-rs, discoverable, resident key required) are the everyday sign-in; the password is the backup and can't be removed. Sessions = SHA-256 of a random token in the `bitone_session` HttpOnly cookie. Every vault/update route takes the `User` extractor. Non-GET requests must come from `BITONE_ORIGIN` (`same_origin` middleware). Passkeys only work on https or localhost.
- **Web ↔ API**: `apps/web/src/proxy.ts` forwards browser `/api/*` to the Rust API at runtime and bounces signed-out page loads to `/login`. Server components use `apiGet` (forwards the cookie, 401 → `/login`); client components use `call` from `lib/client.ts`.
- **Updates** (`crates/api/src/updates.rs`), same design as WattsMyPower: the app only *asks*. It writes `data/update/request`; `updater.sh` (host cron, installed by `install.sh`) runs `install.sh` and reports via `updater.json`/`status.json`/`update.log`. Channels nightly/beta/stable map to main / `vX-beta.N` / `vX` tags (`scripts/release.sh`). Version lives in `crates/api/Cargo.toml` and `apps/web/package.json` (keep equal, CalVer `YYYY.M.N`).
- **Logo**: `components/BrandMark.tsx` (Block Stack mark, `Wordmark`, `Logo` lockup). At ≤16 px the mark goes single-colour.

Checks: `cargo test`, and in `apps/web`: `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm build`.
