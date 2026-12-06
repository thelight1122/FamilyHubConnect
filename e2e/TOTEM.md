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
