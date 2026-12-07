# Folder Totem: e2e

Created: 2026-12-01T11:48:31.517Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- helpers

## Append Log


## 2026-12-06 — PR #11 / #12 (Claude Code, Verus)
- Prototype suite (89 tests) updated for: Rewards renamed to Perks, the dashboard's four module cards, More page buttons opening Family, "1 member" singular.
- `appeal.spec.js` deleted: the Appeal page was removed and its route redirects to Accountability.
- Live suite lives in `e2e-live/` (`playwright.live.config.js`, local Supabase): 21 tests pass. One unidentified local failure was seen once; possibly flaky.

## 2026-12-07 — Live e2e worker crash on Windows (Claude Code, Verus)
- The "possibly flaky" live failure noted 2026-12-06 was a native crash of the Playwright worker process on Windows (exit 3221226505 / 0xC0000409) during `creator studio: poll voting, a photo story and a recorded voice memo`; no assertion failed and no trace was written. Seen 1 in 8 full live runs on Playwright 1.58.2; never seen in CI (Linux).
- After upgrading `@playwright/test` to 1.65.2: 8/8 full live runs passed (21/21 each) and the prototype suite passed 89/89. One crash in eight runs is weak evidence, so treat it as likely fixed, not proven. If it returns, split that test into `test.step`s to see where the worker dies.
- Local live runs need a fresh `npm ci` after dependency changes; a stale `node_modules` (missing `leaflet`) makes the web server build fail before any test runs.

## 2026-12-07 — Supabase removed (Claude Code, Verus)
- The Supabase-backed live suite (`e2e-live/`, `npm run test:e2e:live`) is deleted. This prototype suite (mock sign-in) still runs in CI; the backend is tested by `hosting-proof-family/tests/mariadb-api/`.
