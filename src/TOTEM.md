# Folder Totem: src

Created: 2026-12-01T11:48:31.525Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- arbiter
- assets
- components
- config
- context
- data
- hooks
- lib
- pages
- pod
- templates
- types

## Append Log

### 2026-12-10 — Play Billing web client added (Claude Code, Verus)
- New web half of the Play Billing flow (server contract v0.1), paired with the
  native `FamilyHubBillingPlugin` in `mobile/android-shell`:
  - `lib/billingLogic.ts` — pure decisions (summarizeEntitlement, interpretLaunch,
    interpretVerify, selectOfferToken), unit-tested in `lib/billingLogic.test.ts`
    (node --test, no network); `lib/billing.ts` adds IO + the launch→purchase→verify
    orchestration; `lib/familyHubBilling.ts` is the web copy of the plugin contract.
  - `config/billing.ts` — display catalog; PLACEHOLDER product/base-plan IDs until
    Play Console + server `play.products` are set (env override `VITE_BILLING_CATALOG`).
  - `hooks/useBilling.ts` — entitlement state + subscribe/restore + the
    `purchaseUpdated` listener (verify-then-refresh).
  - `pages/more/SubscriptionPage.jsx` — adult-only route `paths.moreSubscription`;
    linked from the More → Account list.
- Thin-native principle: the native plugin is reached via the injected
  `window.Capacitor` global (no `@capacitor/core` build dependency added). Every
  native path is guarded by `isNativePlatform()`, so the plain website is
  unchanged and billing is inert until run in the Android shell.
- Verified: `npm run test:unit` 19/0, `npm run typecheck` clean, scoped ESLint
  clean, `npm run build` OK (SubscriptionPage code-split). NOT_RUN: real purchase
  (needs a signed Play internal-testing build). For Codex review before any merge.

