# BitOne

Keep your bitcoin in your own hands. BitOne watches your hardware wallets and
exchange accounts in one place, sweeps exchange balances home to cold storage,
and guards withdrawals with policies (whitelists, time-locks, limits).

Design reference: the "BitOne — Design Explorations" canvas (Vault Pro direction).

## Install

### On Proxmox (recommended)

From the Proxmox host's shell (the web UI's **Shell**, or SSH), as root:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/KlemmyDev/bitone/main/scripts/proxmox-lxc.sh)
```

A menu offers **Default** (the recommended settings) or **Advanced** (ID, hostname, CPU, memory, disk, storage, bridge, DHCP or static IP, VLAN, port, the `https://` address for passkeys, channel, root password, SSH keys). It then creates an unprivileged Debian LXC with nesting on (so Docker can run), installs BitOne in `/opt/bitone`, adds the address and commands to the container's **Summary** notes, and prints the address and the one-time set-up code for the first account.

| Recommended | |
| --- | --- |
| CPU | 4 cores, so updates (which build the Rust API and the web app) finish in a few minutes |
| Memory | 4 GB, plus 1 GB swap; less than 3 GB can run out during the Rust build |
| Disk | 20 GB: Docker's images and build cache, the database and its backups |

Without the menu:

```bash
bash proxmox-lxc.sh --yes                                         # recommended settings, DHCP
bash proxmox-lxc.sh --ctid 130 --ip 192.168.1.60/24 --gateway 192.168.1.1 \
  --origin https://bitone.home.example --channel stable --yes
```

Without `--origin`, BitOne's address is `http://<container IP>:3000` with password sign-in (passkeys need `https://`, see below), so give the container a static IP or a DHCP reservation: sign-in is tied to that address. Later, from the host, without logging into the container:

```bash
bash proxmox-lxc.sh --update 130       # update (or use Settings › System & updates in BitOne)
bash proxmox-lxc.sh --status 130       # version, channel, address, passkeys, account
bash proxmox-lxc.sh --setup-code 130   # the one-time code, until the first account exists
```

Inside the container, `bitone-update` runs the installer (`bitone-update --channel stable`, …).

### On any Linux machine or Mac

BitOne runs in Docker on a Linux machine (a home server, a Raspberry Pi with a 64-bit OS, an existing Proxmox container with **Options › Features › nesting** on) or a Mac with [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/). Run the installer:

```bash
curl -fsSL https://raw.githubusercontent.com/KlemmyDev/bitone/main/install.sh | bash
```

(Prefix commands with `sudo` if you're not logged in as root, and run `apt install -y curl` first on a minimal system.) It downloads BitOne into a `bitone` folder where you run it (installing git first if it's missing, asking first; `BITONE_DIR=/opt/bitone` before `bash` chooses another folder). On Linux it installs Docker if it's missing (asking first) and sets it to start at boot; on a Mac it starts Docker Desktop if it isn't running. If you'd rather read the script first, download it, look it over, then run it:

```bash
curl -fsSLO https://raw.githubusercontent.com/KlemmyDev/bitone/main/install.sh
bash install.sh
```

It asks for the port to serve BitOne on (3000 unless you change it) and the address you'll open it at, saves your answers to `.env` (made from `.env.example`, with any secrets generated), builds and starts it, waits until it's responding, and prints its address. `--yes` takes the defaults without asking; settings can be passed in, e.g. `BITONE_ORIGIN=https://bitone.example.lan bash install.sh --yes`.

**Passkeys need HTTPS.** Sign-in uses passkeys, and browsers only allow them on an `https://` address, or on `http://localhost` on the machine BitOne runs on. To use it from other devices, put it behind a reverse proxy with a certificate (for example [Caddy](https://caddyserver.com/) or [Tailscale Serve](https://tailscale.com/kb/1312/serve)) pointing at port 3000, and set `BITONE_ORIGIN` in `.env` to that address (`https://bitone.example.lan`) and `BITONE_RP_ID` to its host name (`bitone.example.lan`); then run `bash install.sh` again. A plain `http://192.168.x.x:3000` address works in the browser with password sign-in; BitOne turns passkeys off there (they can't be made or used at an IP address) and says so in Settings.

**The first visit** asks you to create the first account with a one-time set-up code, which the API prints when it starts: `docker compose logs api` shows it (`install.sh` reminds you).

Only the web app is published on this machine; the API is reachable only from the web app, inside Docker. Your data is in `data/` (`bitone.db`, the backups, and the notes in `data/update/`), and your settings in `.env`: `install.sh` keeps them readable by you alone and never overwrites them.

### Everyday use

Run these from the `bitone` folder:

| Command | What it does |
|---|---|
| `bash install.sh` | update to the latest version on your release channel (backs up the database first) |
| `bash install.sh --channel stable` | follow another release channel (`nightly`, `beta` or `stable`) from now on, and install its version, newer or older |
| `bash install.sh --yes` | install or update without questions |
| `docker compose stop` / `docker compose start` | stop it, and start it again |
| `docker compose logs -f --tail=50` | watch the logs (add `api` or `web` for one of them) |

## Updating

`bash install.sh` gets the latest version on your [release channel](#release-channels) from GitHub, [backs up the database](#backups), rebuilds and restarts, and waits until it responds. If you've edited any of BitOne's files, it stops rather than overwrite them.

**From BitOne.** `install.sh` also adds a cron job (marked `# BitOne: updates from the web app` in `crontab -l`) that runs `updater.sh` every minute, so **Update now** in BitOne can do the update: BitOne leaves a request in `data/update/`, and `updater.sh` runs `bash install.sh --yes` on this machine, as you would, writing its output to `data/update/update.log` and how it went to `data/update/status.json`. BitOne only asks: it can't run anything itself, and its containers get no access to Docker. It needs Docker usable without a password (your user in the `docker` group, or Docker Desktop) and no local changes to BitOne's files; otherwise BitOne says why, and `bash install.sh` updates it by hand. A request that waits more than 15 minutes (the cron job wasn't running) is dropped rather than acted on late. To remove the cron job: `crontab -l | grep -v 'BitOne: updates from the web app' | crontab -`.

## Release channels

An install follows one of three, chosen in BitOne or with `bash install.sh --channel <channel>`:

| Channel | What it gets |
|---|---|
| Nightly | every change as soon as it's merged to `main` |
| Beta (the default) | pre-releases (tags like `v2026.12.0-beta`, then `-beta.2`) and every stable release, whichever is newer |
| Stable | stable releases only (tags like `v2026.12.0`) |

A new install follows Beta. Until something is released on a channel, an install on it stays on the version it has. An update installs the channel's version, so moving to a channel behind the one you're on (Nightly to Stable) goes back to its older version, after backing up the database. The channel is kept in `data/update/channel`, where BitOne and `install.sh` both read it.

**Releasing.** Nightly is `main`, so merging is releasing it. Beta and stable are tags, made with `scripts/release.sh` (it needs push access, and `gh` for the GitHub release page):

```bash
scripts/release.sh beta                     # the latest on main, as v<version>-beta (then -beta.2, -beta.3…)
scripts/release.sh stable v2026.12.0-beta   # promote a beta that's been tried
scripts/release.sh stable                   # or the latest on main, straight to stable
```

The version is the commit's own, from `crates/api/Cargo.toml` (`apps/web/package.json` has to match): CalVer that stays valid semver, `YYYY.M.N`. Each stable tag is used once, so the next stable release needs `N` bumped in both (and merged) first. Releases are only made from commits on `main`; it shows what's changed since the channel's last release and asks before pushing the tag. Deleting a tag on GitHub takes a release back: installs on its channel move to the one before at their next update.

## Backups

Every update backs up the database to `data/backups/` first, named by when it was made and the version (and channel) that made it: `bitone-20261205-093000-2026.12.0-beta.db`. It's SQLite's online backup, made while BitOne keeps running (in the API's container, or with `sqlite3` on this machine); failing those, the API is stopped while the file is copied. If it can't be backed up at all, the update stops before rebuilding (`bash install.sh --no-backup` goes ahead anyway). The newest 5 are kept, plus the newest from each of the last 5 versions and from each channel, so the last backup from before you tried a beta stays.

They live on the same machine, so for a copy that survives losing it, copy `data/` and `.env` somewhere else now and then (stop it first with `docker compose stop` for a consistent copy, then `docker compose start`).

To restore one, from the `bitone` folder:

```bash
docker compose stop api
# Remove the database's journal first: left beside a restored database, SQLite would replay it into it.
rm -f data/bitone.db-wal data/bitone.db-shm
cp data/backups/bitone-20261205-093000-2026.12.0-beta.db data/bitone.db
docker compose start api
```

(Prefix the `rm` and `cp` with `sudo` if they say permission denied.)

## Layout

| Path | What |
| --- | --- |
| `apps/web` | Next.js 16 web app (App Router, Tailwind v4) |
| `crates/api` | Rust API (axum) with SQLite: vaults, sign-in, audit log, policies, updates |
| `docs/ROADMAP.md` | The plan from here: wallets, exchanges, prices, sweeps |

## Run it

Two terminals:

```bash
cargo run -p bitone-api        # http://127.0.0.1:8080
```

```bash
cd apps/web && pnpm install && pnpm dev   # http://localhost:3000
```

The web app reads `BITONE_API_URL` (default `http://127.0.0.1:8080`).

## Checks

```bash
cargo test
cd apps/web && pnpm lint && pnpm exec tsc --noEmit && pnpm build
```
