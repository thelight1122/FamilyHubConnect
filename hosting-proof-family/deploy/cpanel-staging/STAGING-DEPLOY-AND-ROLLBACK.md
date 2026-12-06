# Namecheap cPanel Staging Deployment & Rollback Contract

**Target Hosts (Per-Account Separation — Do NOT Cross-Deploy):**
- **SubMinder:** Namecheap `Stellar18` / `server241` (MariaDB 11.4.13; published Stellar reference: 50% CPU, 1 GB RAM, 20 entry processes, 50 MB/s IO, **50 outgoing emails/hour/domain** — requires persisted reminder queue, retry/backoff, and per-domain send budget reserving headroom for auth/recovery).
- **Family Hub Connect:** Namecheap `StellarBus18` / `business151` (working assumption; MariaDB 11.4.13; published Business reference: 100% CPU, 2 GB RAM, 40 entry processes, 10,000 outgoing emails/hour/domain — verify in its own cPanel account).
- Keep sessions, config, databases, and private media roots strictly separate per product/account. Shared IP is inventory only (not DB endpoint or DNS A-record instruction).
**Scope:** Private synthetic-data staging only. Do not overwrite existing public sites or production databases.

## 1. Isolated Directory Layout
```text
/home/<cpanel_user>/
├── config/
│   └── <app>-staging.php          # chmod 0640 (outside webroot; never in public_html)
├── private_media/
│   └── <app>-staging/             # chmod 0750 (outside webroot; authenticated PHP streaming only)
├── releases/
│   └── <app>-staging-<YYYYMMDD-HHMM>/  # immutable release directory (Vite dist + /api)
└── public_html/
    └── <staging-subdomain>/       # docroot (symlink to active release, or clean copy if symlinks restricted)
```

## 2. Canonical Host, Proxy Trust & `__Host-` Cookie Contract
- Bind HTTPS redirects and `app_origin` strictly to the chosen canonical staging hostname (`canonical_host`); never treat arbitrary `Host` headers as deployment identity.
- Do not blindly trust `X-Forwarded-Proto` / `X-Forwarded-For` headers; configure `trusted_proxies` only after verifying actual `business151` proxy behavior.
- `__Host-` session cookies MUST be emitted with `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and **no `Domain` attribute** (`domain => null`). The auth/session provider must enforce this contract.

## 3. Least-Privilege MariaDB 11.4 Accounts
- **Migration User (`<cpanel>_mig`):** Used only during controlled schema migrations (`CREATE`, `ALTER`, `INDEX`, `REFERENCES`, `SELECT`, `INSERT`, `UPDATE`, `DELETE`). Never stored in runtime `config/<app>-staging.php`.
- **Runtime User (`<cpanel>_app`):** Granted strictly `SELECT, INSERT, UPDATE, DELETE` on `<cpanel>_<app>_staging.*`. No `DROP`, `ALTER`, `GRANT`, or `FILE`.

## 4. Staging Access Restriction & Routing Verification
- Protect staging docroot with cPanel Directory Privacy (HTTP Basic Auth) or server-enforced synthetic allowlist until authentication, two-account isolation, and private-media checks pass.
- Exclude draft legal pages from public deployment; preserve Family Hub's fail-closed Vite legal draft guard.
- **Mandatory staging routing check:** Verify that `/api` (without trailing slash) and `/api/*` stay in JSON/API handling, and that absent `/privacy/`, `/terms/`, `/icons/*`, `/assets/*`, `/manifest.webmanifest`, `/sw.js`, `/offline.html` paths return HTTP `404` (never `200` React `index.html`). *(Apache `.htaccess` behavior has not been executed locally.)*

## 5. Staging-Only Rollback Procedure (Hash-Bound, Not Lossless for Schema)
1. **Pause writes / enable maintenance mode** on staging before taking the pre-cutover backup.
2. Record the SHA-256 of the release bundle and take a `mysqldump` snapshot to `/home/<cpanel_user>/backups/<app>-staging-<release_sha256_short>-<timestamp>.sql.gz` (`chmod 0600`), recording the backup file's SHA-256 alongside the release SHA-256.
3. **Code rollback (staging-only):** Point docroot symlink (or restore previous release copy if symlinks are restricted) to the prior known-good `releases/<app>-staging-<prev>/`.
4. **Schema/DB rollback (staging-only):** Pause writes, restore the hash-bound `mysqldump` snapshot into the staging DB, and run a measured restore verification check (schema version + synthetic row count + auth smoke). **Warning:** Restoring a DB snapshot discards any records written after the backup; do not treat schema rollback as a lossless pointer swap.

## 6. Account-Specific Facts to Verify in Each Authorized cPanel Session
- Active PHP 8.x version and enabled extensions (`pdo_mysql`, `mbstring`, `fileinfo`, `openssl`, `json`) on `server241` (SubMinder) and `business151` (Family Hub).
- Each account's local MariaDB 11.4 socket/port and `InnoDB` / `utf8mb4` defaults.
- Selected dedicated staging subdomain & docroot per account (confirming zero conflict with existing sites).
- Account-specific cron interval, SMTP hourly relay limits (especially SubMinder's 50/hr/domain Stellar budget), proxy headers, and account disk/inode quota (including Namecheap's assessment of `server241` host-level `/home` 85% and `/var` 87% warnings before staging backup/upload).
