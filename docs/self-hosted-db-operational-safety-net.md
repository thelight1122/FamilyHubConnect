# Self-Hosted DB — Operational Safety-Net Checklist

Written for Tracey as operator of the Family Hub Connect self-hosted stack
(cPanel/shared hosting + MariaDB + PHP API, Stripe Managed Payments billing,
family data including minors). This is the set of responsibilities you take on by
self-hosting instead of using a managed DB — the speed and cost are already yours;
this list keeps the risk side covered. Cadence is a suggested minimum.

## 1. Backups (have them, automatically)

- [ ] **Automated daily DB dump** (`mysqldump`/cPanel backup) of the production
      database, not just on-deploy. Codex backing up before each deploy is good, but
      deploys are irregular — add a scheduled daily job.
- [ ] **Back up uploaded media too**, not only the DB. Timeline photos / avatars live
      on the filesystem; a DB-only backup loses them.
- [ ] **Keep an off-server copy.** A backup sitting on the same host dies with the
      host. Pull a copy to a second location (another provider, encrypted cloud bucket,
      or your own machine) at least weekly.
- [ ] **Encrypt backups at rest** — they contain family data about minors. Never leave
      a plaintext dump in a web-reachable directory.
- [ ] **Retention** that matches the Privacy Policy: active data removed within 30 days
      of account deletion, backup copies purged within 90 days. Don't keep dumps
      forever "just in case" — that contradicts your own policy.

## 2. Restore drills (THE one people skip)

- [ ] **Actually restore a backup to a scratch database** on a schedule (monthly is
      fine). A backup you've never restored is a hope, not a safety net.
- [ ] Verify the restored copy: row counts sane, a known family's records intact,
      uploaded media present and openable.
- [ ] Write down your targets: **RPO** (how much data you can afford to lose — e.g.
      "≤ 24 h" means daily backups) and **RTO** (how long a restore takes). Know these
      before an incident, not during one.

## 3. Patching & versions

- [ ] Apply **MariaDB** security updates and **PHP** updates on a regular cadence
      (monthly check; security advisories sooner). Note your current MariaDB/PHP major
      versions and their end-of-life dates so you're not stranded on an unsupported one.
- [ ] Keep cPanel / the OS current — on shared hosting the provider usually patches the
      OS, but **confirm** that and know what's yours vs theirs.

## 4. Monitoring & alerts

- [ ] **Uptime check** on the production site/API (external pinger) that alerts you,
      not one you have to remember to look at.
- [ ] **Disk space** — media uploads grow silently; a full disk takes down the DB.
      Alert well before full.
- [ ] **DB connection limit** — shared hosting caps concurrent connections; watch for
      "too many connections" in logs. This is the classic "fast until it isn't."
- [ ] **Error-log review** — PHP + DB error logs; don't let them only be read after a
      complaint.
- [ ] **Billing-specific:** confirm the **hourly reconcile cron is actually running**
      (log a heartbeat / last-run timestamp and alert if stale), and watch **Stripe
      webhook delivery** in the Stripe dashboard for failures. These are the two things
      that keep entitlement correct; a silently dead cron is invisible until a customer
      is wrongly granted or denied.

## 5. Secrets & access

- [ ] **Stripe secret key + webhook signing secret** live **outside the web root and
      outside git**, readable only by the app user. Verify they're not in a
      browser-reachable path and not committed anywhere.
- [ ] **DB credentials** least-privilege: the app user has only the rights it needs,
      not root. Separate admin creds from app creds.
- [ ] **2FA on cPanel and the Stripe dashboard.** These are the keys to the kingdom.
- [ ] **Know who has access** (you, Codex's tooling, the host) and have a way to
      **rotate** DB passwords and Stripe keys if one leaks.

## 6. Data protection (family + minors)

- [ ] **TLS everywhere** — the HTTPS-rollback validation you already have as a gate
      covers the transport; keep the cert auto-renewing and monitored for expiry.
- [ ] Confirm **per-family isolation** holds in production (each family reaches only its
      own rows) — it's verified in tests; spot-check it survives each deploy.
- [ ] Honor **deletion requests** on the documented 30/90-day timeline, backups
      included, so a deleted child's data doesn't linger in an old dump past 90 days.

## 7. Incident readiness

- [ ] A one-page **"site is down / DB is corrupt" runbook**: where backups are, the
      restore command, how to roll back a bad deploy (you have HTTPS-rollback
      validation — fold it in here), and the hosting provider's support contact + your
      account details.
- [ ] Know the host's **support SLA** — on shared hosting, recovery time partly depends
      on them. If that's too slow for a paid product, that's the real argument for
      managed hosting later (not speed).

## 8. Capacity / growth triggers

- [ ] Note the thresholds that would mean "outgrown shared hosting": sustained
      connection-limit hits, CPU/IO throttling by the host, disk you can't grow, or a
      restore time (RTO) longer than you can tolerate. **These** — not latency — are the
      signals to revisit managed hosting (Supabase or a dedicated/VPS Postgres/MariaDB).

---

**Bottom line:** of all of the above, the two that matter most and are easiest to
neglect are **§2 restore drills** and **§4 reconcile-cron + webhook monitoring**. Nail
those two and your self-hosted setup is genuinely the stronger choice for this app.

*Prepared by Verus (Claude Code), 2026-12-12. A living doc — adjust cadences to taste.*
