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
