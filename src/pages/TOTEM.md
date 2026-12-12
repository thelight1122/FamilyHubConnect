# Folder Totem: src/pages

Created: 2026-12-01T11:48:31.529Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- adult
- finance
- more
- onboarding
- sports

## Append Log


## 2026-12-06 — PR #11 / #12 (Claude Code, Verus)
- `finance/FinancePage.jsx` picks by backend: `AllowanceWalletPage` on the PHP API, `FamilyBankPage` (loans and approvals) on Supabase.
- `LoginPage.jsx`: "Create Family Account" goes to the onboarding wizard unless the user arrived from an invite link (`next`).
- `more/FamilyMembersPage.jsx` and onboarding add members as Adult, Child 13+ (invite, age confirmed) or Child under 13 (managed profile, no login).

## 2026-12-07 — Age check for existing child logins (Claude Code, Verus)
- `more/FamilyMembersPage.jsx`: adults see "Confirm your children's ages" for members with `needs_age_check`, with "They're 13 or older" / "They're under 13" (the latter asks for confirmation; it removes the child's login). Only the PHP API reports `needs_age_check`; with Supabase the section never shows.

## 2026-12-07 — Supabase removed (Claude Code, Verus)
- Pages no longer read `supabaseAuthEnabled`. Health, Constitution, Timeline, Locker Room, Pet Hub and Team Chat now gate live saves on `apiAuthEnabled` (before, on the PHP API they showed success without saving, e.g. "Health event logged!"). Loans, Family Court and Creator Studio have no endpoint and stay previews. Password reset by email says it is not available yet.

## 2026-12-12 — Codex: authorized checkout wording deployment
- Tracey requested change+deploy after inbox review. Based on client1eb4660; web pending label Checkout awaiting completion; checkout_pending message explains same-plan resume and expiry up to1hour from creation. Native label retained; existing assertion updated.55unit/typecheck/build pass. Static staging78hashes verified, authenticated label seen. PatchSHA2560AEE6BEFF92BCC2CC4FB9F291B2AFA6234AAED4F27D774C2AD0EE6E20B5A47CA; release345D1912057780E8745BF8DA91FFEAEBE83A0F8FB17CCE77CE9304F2D321D687. Source edits uncommitted; preserve unrelated files. Server/config/DB unchanged.

