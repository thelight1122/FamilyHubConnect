# Totem: hosting-proof-family/deploy/coming-soon

Append-only. Add new entries at the end; never rewrite earlier ones.

## Purpose
A static placeholder for the apex `familyhub-connect.online` until production
launches. Staging lives at `staging.familyhub-connect.online` (see
`../cpanel-staging/TOTEM.md`).

## Files
- `index.html`: self-contained page (inline CSS, system fonts, no scripts,
  no trackers, `noindex`).
- `.htaccess`: HTTPS only; every path serves `index.html`, so files left in the
  folder from an older release (an `api/`, a `config.php`) cannot be reached;
  PHP and config files denied even without mod_rewrite; security headers and a
  strict Content-Security-Policy.
- `package.ps1`: copies the page, `.htaccess`, `public/icons/family-hub-logo.jpg`
  and `public/icons/icon-192.png` into `out/fhc-coming-soon-<stamp>/` and zips it
  with a SHA-256. `out/` is not committed.

## Append Log

## 2026-12-07 — Created (Claude Code, Verus)
- Built on Tracey's request to take the apex off an old staging build that
  still had the invite-accept bug fixed in PR #25.
- Deploy: empty the apex docroot (after keeping a copy and noting its
  `config.php` database name), then upload the zip's contents.

## 2026-12-07 — Live on the apex (Claude Code, Verus)
- Tracey uploaded `fhc-coming-soon-20261207-1506.zip` to the apex docroot. Every path checked (including `/api/health`, `/config.php`) returns the page; `/.env` 403 (server rule); HTTPS redirect and headers present.
- The apex's old `config.php` pointed at the same database as staging. With the apex now static, only staging uses it.
