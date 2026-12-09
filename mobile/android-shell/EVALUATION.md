# Android candidate: Capacitor evaluation (2026-12-09)

Scope (from Codex): Android first, iOS deferred. Prove sign-in, private media
and family isolation on Android in an isolated candidate. Keep web behavior and
server-side credentials. Coordinate mobile sign-in and billing before production.

## Approach
Capacitor 9.1.1 shell in `mobile/android-shell`, with `server.url` pointing at
the hosted site. The app is the same React/PHP/MariaDB site in a WebView:
- No backend changes. The `__Host-` session cookie stays first-party, httpOnly
  and server-side; the app stores no tokens.
- Each web deploy updates the app (no store release for web changes).
- Offline: a small built-in page (`www/index.html`) shows when the site can't load.

## Results on a real phone (Moto G Stylus 5G 2022, Android 13)
Two test families made on staging; Family A uploaded a timeline photo.

| Check | Result |
|---|---|
| Sign in as A inside the app | 200, `/api/family/core` shows Family A only |
| A opens A's photo | 200 image/png |
| Close app (Home, then force-stop), reopen | still signed in as A (after fix 2) |
| Sign in as B, `/api/family/core` | Family B only |
| B requests A's photo from the server | **404** |
| Signed-out request for the photo (PC) | 401 |

## Findings
1. **Certificate:** staging's chain ends at *SSL.com TLS RSA Root CA 2022*,
   which Android 13's system store lacks, so the WebView showed a black screen
   (net_error -202). The shell trusts that root for `familyhub-connect.online`
   only (`res/xml/network_security_config.xml`). Better long-term: serve a chain
   Android already trusts (Let's Encrypt, or SSL.com's cross-signed chain).
2. **Cookies not saved on close:** the WebView writes cookies to disk only now
   and then, so closing the app could bring back an older session.
   `MainActivity` now flushes cookies whenever the app leaves the screen.
3. **Cached photos on a shared device:** media was sent with
   `private, max-age=3600`, so a phone replayed Family A's photo to Family B
   from its cache. The server was right (fresh request: 404). Fixed in PR #73
   (`no-cache` + ETag; the server checks access on every view).
4. **Sign-in page shown when already signed in:** `/` always went to `/login`.
   Fixed in PR #74.

## Not yet decided (coordinate with Codex before production)
- **Billing:** Family Hub has no billing yet. Google Play requires Play Billing
  for digital subscriptions bought inside the app. Choose one shared approach
  for SubMinder and Family Hub.
- **Sign-in:** the cookie session works as-is. Passkeys or Google sign-in would
  be a later, shared decision.
- **Release:** a signed release build, and `webContentsDebuggingEnabled` set to
  false for release (it is on here for testing).

## Decision: certificate (2026-12-09)
The host can't change its AutoSSL issuer (SSL.com). Tracey and Verus keep the
in-app trust anchor permanently: it is scoped to familyhub-connect.online,
keeps the system trust store, and the root is valid to 2046. A hand-installed
90-day certificate was rejected: one missed renewal takes the site down.

## Decision: subscription ownership (2026-12-09)
Tracey: a subscription belongs to the family and stays with the family if the
adult who bought it leaves. The server binds the purchase token to the family
(and records the purchaser); the grant keeps applying to the family until the
store subscription ends. Renewal and cancellation stay in the purchaser's
Google Play account, so a departed purchaser can still cancel; the family keeps
access until the paid period ends, and any adult can then subscribe again.
