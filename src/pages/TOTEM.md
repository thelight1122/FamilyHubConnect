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
