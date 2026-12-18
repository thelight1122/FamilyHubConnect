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


### 2026-12-10 — Codex combined-review fixes W001/W002/W003 (Claude Code, Verus)
Addressed 3 of Codex's 4 REQUEST-CHANGES findings on the web client (the 4th,
N002-R1, is native — fixed on `candidate/android-capacitor` @ 83cb477).
- **W001 (P1) native path was dead.** The installed Capacitor native-bridge
  exposes plugins at `window.Capacitor.Plugins.<Name>` and defines NO
  `registerPlugin` on the global, so `getBillingPlugin()` always returned null
  on a real device → every purchase read as "unsupported". Extracted the
  Capacitor access into `lib/capacitorBilling.ts` (isolated, no apiClient import)
  and now resolve `Plugins.FamilyHubBilling` first, falling back to
  `registerPlugin` only if a host provides it. `lib/capacitorBilling.test.ts`
  is an integration test built on the REAL bridge shape (no fake registerPlugin),
  so this defect can't come back silently.
- **W002 (P2) listener scoped to one page.** The GLOBAL `purchaseUpdated` listener
  used to live only in `useBilling()`, mounted solely by SubscriptionPage, so a
  completion arriving on any other screen was dropped. Moved it into a new
  app-level `hooks/useBillingLifecycle.ts`, mounted once in `MainLayout`
  (adults, native only): registers the listener for the whole session, reconciles
  via queryPurchases on mount, and tears down / re-attaches on account/role change.
  `useBilling()` keeps entitlement + subscribe/restore but no longer owns the listener.
- **W003 (P2) price truncation.** SubscriptionPage showed only `pricingPhases[0]`,
  hiding intro/recurring terms and risking a "Free" trial shown as the price.
  Added pure, tested `describeOffer`/`describePricingPhase` (+ period humanizers)
  in `billingLogic.ts`; the page now renders the full ordered trial→intro→recurring
  pricing and only enables Subscribe once a real offer has resolved for the plan.
- Verified: `node --test src/**/*.test.ts` 31/0 (was 19/0), `tsc --noEmit` clean,
  scoped ESLint clean, `vite build` OK. NOT_RUN: real purchase (needs signed
  Play internal-testing build). For Codex re-review before any merge.

### 2026-12-10 — Subscription catalog LOCKED + Play Console setup doc (Claude Code, Verus)
Tracey locked pricing: flat per family (unlimited members), $9.99/mo, $99.99/yr
(~2 months free), 7-day free trial on monthly. IDs unchanged (already real):
product `family_hub_premium`; base plans `premium-monthly` (P1M) / `premium-yearly`
(P1Y); trial offer `premium-monthly-trial`.
- `config/billing.ts`: PLACEHOLDER_CATALOG -> real DEFAULT_CATALOG with final
  labels/blurbs; prices are NOT hardcoded (read from Google Play at runtime).
  Removed `billingCatalogIsPlaceholder` (catalog is now the real one).
- `SubscriptionPage.jsx`: replaced the config placeholder banner with a runtime
  pre-live notice (native + no offers resolved + not loading) — "Pricing loads
  from Google Play once the store listing is live."
- New `docs/play-console-subscription-setup.md`: exact Console field values,
  matching server `play.products` allow-list, staging VITE_BILLING_CATALOG JSON,
  go-live gates (signed AAB on Internal testing; Tracey holds keystore).
- Server allow-list to send Codex: family_hub_premium -> { premium-monthly:
  [null, premium-monthly-trial], premium-yearly: [null] }.
- Verified: node --test 31/0, tsc clean, scoped ESLint clean, vite build OK.
- Roadmap note (NOT built this turn): reloadable cards / digital wallet / family
  banking money-loading = separate Stripe feature (sandbox up, service applied).
  Real-money/stored-value must NOT use Play Billing (Play policy) — Stripe is the
  required separate rail. To surface in-app as "coming soon" (placement TBD).

### 2026-12-10 — "Coming soon" teaser: reloadable cards & family wallet (Claude Code, Verus)
Tracey: surface the upcoming Stripe-based family-banking feature as "coming soon"
on BOTH the Family Bank page and the Subscription page (her choice). Informational
only — no inputs, collects nothing, no Stripe code added.
- `pages/finance/FamilyBankPage.jsx` (parent/adult view): teaser card at the top
  of ParentBankView. NOTE: this file is Windows-1252 + CRLF (byte 0x85 ellipsis);
  edited via a latin-1 byte-safe patch (inserted text is pure ASCII) so the
  encoding/line-endings are preserved. Do NOT open it with a UTF-8-only writer.
- `pages/more/SubscriptionPage.jsx`: matching teaser card after the plans list.
- Verified: scoped ESLint clean, vite build OK, unit 31/0 (unchanged).

### 2026-12-10 — Trial-offer selection + "request a feature" button (Claude Code, Verus)
- **Trial preference.** New pure `selectBestOffer` in billingLogic.ts: Google
  returns only offers the user is eligible for, so when a free-trial offer is
  present the client prefers it (else base offer, else first). `startPurchase` now
  resolves the offer BEFORE calling launch and passes the chosen offerId to launch,
  so the launch ref binds to the exact offer purchased (avoids server
  launch_mismatch). `launch(plan, offerId, csrf)` signature updated (offerId omitted
  for base plan). SubscriptionPage display uses selectBestOffer too, so it shows
  "7-day free trial -> then $9.99/month". 4 new selectBestOffer tests.
- **Feature-request button.** Adult-only card on MorePage ("Have a feature idea?")
  linking via mailto: to Features@familyhub-connect.online (subject + body prefilled).
  Informational, collects nothing on our side; opens the device mail app. Tracey is
  creating that mailbox. (Child-safety: gated to adults; can open to all if Tracey asks.)
- Verified: node --test 35/0 (was 31), tsc clean, scoped ESLint clean, vite build OK.

### 2026-12-10 — Codex recheck fix W002-R1 (Claude Code, Verus)
Codex recheck (REVIEW.md sha 7d2ba44a…1280a28) found the lifecycle listener still
crashed on-device: the installed native-bridge returns addListener's {remove}
handle SYNCHRONOUSLY, so `.then()` threw "then is not a function" → effect threw,
restore + cleanup never ran.
- Added pure `normalizeListenerHandle(result)` in capacitorBilling.ts: Promise.resolve
  wraps either a sync handle or a Promise<handle>, returns Promise<removeFn> that
  tolerates sync/async remove(). useBillingLifecycle uses it — no `.then()` on a raw
  handle. 3 new tests cover the real sync-handle shape + the Promise fallback.
- Verified: node --test 38/0, tsc clean, scoped ESLint clean, vite build OK.
- Still open from same recheck: N002-R2 (native generation-scoped callbacks) on
  candidate; server nested-map + null-equality (server branch, Codex's lane).

### 2026-12-10 — PIVOT to consumption-only (Stripe on web), US-first (Claude Code, Verus)
Tracey decided (after weighing 3 payment rails): single rail = Stripe on the web;
every app consumption-only; US first. No Play Console products. Play Billing code
stays in the repo DORMANT (native 258346a, web b394800, server 2a15b5c) for a
possible regional re-enable later.
- `pages/more/SubscriptionPage.jsx`: rewritten consumption-only. Removed all in-app
  purchase UI (Play Subscribe/restore, Play pricing from getSubscriptions,
  selectBestOffer/describeOffer display, RESULT_MESSAGE). Now shows server-verified
  entitlement status (provider-neutral wording) + static Premium summary
  ($9.99/mo, $99.99/yr, 7-day trial). Native (in Android shell): "subscribe/manage
  on the web at familyhub-connect.online" — NO purchase flow (store policy). Browser:
  placeholder "online checkout being set up" until the Stripe endpoint lands.
- `templates/main/MainLayout.jsx`: stopped mounting useBillingLifecycle (no Play
  purchase listener under consumption-only). Hook file kept, dormant.
- Entitlement DISPLAY uses the existing provider-agnostic summary (entitled/until/
  pending), so it's unchanged whether a grant comes from Play or (soon) Stripe — no
  dependency on Codex's Stripe grant shape.
- STILL PENDING (Codex lane): server Stripe Checkout + webhook -> entitlement, then
  wire the browser Stripe button here. Lane split sent to Codex (2026-12-10T233649Z).
- Verified: ESLint clean, tsc clean, node --test 38/0, vite build OK.

## 2026-12-10 (Verus) — Consumption-only native UI: account + website buttons
- Tracey locked consumption-only (no in-app link-out to checkout/portal, matching
  SubMinder). In-app allowance she approved: a "Manage My Account" button (in-app nav)
  + a "Family Hub Connect Website" link; billing portal stays browser-only.
- SubscriptionPage.jsx native branch rewritten: replaced the old "subscribe/manage on
  the web" purchase-direction text with two neutral buttons:
    - "Manage My Account" -> navigate(paths.moreFamily) [in-app Profile Settings/Family].
    - "Family Hub Connect Website" -> window.open('https://familyhub-connect.online',
      '_blank','noopener,noreferrer') [system browser, HOME page only — never
      pricing/checkout/portal].
  Microcopy neutralized to a statement of fact ("Subscriptions are managed on the web
  at familyhub-connect.online.") — no imperative to buy. Browser branch unchanged
  (checkout placeholder, only renders when !native).
- Native-route AUDIT (Codex-requested) done across src: NO in-app checkout/portal/
  pricing/stripe link reachable anywhere. Only window.open is HealthPage PDF export;
  location.assign calls are internal dashboards. PASS.
- Display already reads top-level entitlement.pending, compatible with Codex's proposed
  additive pending:boolean / stripe_enabled:boolean. summarizeEntitlement alignment
  deferred to v0.2 wiring (server not built yet).
- Verified: ESLint clean, tsc clean, node --test 38/0, vite build OK. NOT yet committed.

### 2026-12-11 — Browser Stripe checkout/portal wired (Claude Code, Verus)
- Consumption-only is unchanged: the browser (`!native`) half of
  `pages/more/SubscriptionPage.jsx` now calls the server's Stripe endpoints; the
  native (Android shell) branch still shows NO purchase flow or checkout/portal
  link (only Manage My Account + non-linked `familyhub-connect.online` text).
- `lib/billing.ts`: `startWebCheckout(plan,csrf)` → `POST /api/family/billing/stripe/checkout`
  `{plan:'monthly'|'yearly'}`; `openWebBillingPortal(csrf)` → `POST /api/family/billing/stripe/portal`
  (no body). Both return `{ok,url}`; the returned URL host is re-checked
  client-side (`checkout.stripe.com` / `billing.stripe.com`, https) before
  `window.location.assign`. Types `WebBillingPlan`, `WebBillingResult`.
- `hooks/useBilling.ts`: `webCheckout`/`webPortal` (reuse `busy`, csrf from `csrfRef`).
- Buttons render only when `entitlement.stripeEnabled` (server built + Stripe
  configured); otherwise the "online checkout is being set up" notice stays. Web
  prices are fixed/server-enforced ($9.99/mo + 7-day trial, $99.99/yr), so labels
  state them. Plan keys `monthly`/`yearly` = the server's `stripe.prices` keys
  (distinct from the Play `productId`/`basePlanId`).
- Server endpoints target Codex's `codex/familyhub-stripe-server-20261210`
  (commit `8da3f68`, contract v0.4.1) — not yet on main or staging.
- Verified: typecheck clean, unit 41/41, scoped ESLint clean, vite build OK.

## 2026-12-12 — Web billing capability model + error handling (Codex review fixes)
- `SubscriptionPage` no longer uses `canManage = entitled || pending`. The browser
  Stripe action is chosen by pure `webBillingView(summary)` in `billingLogic.ts`:
  `'manage'` (a Stripe grant OR `pending` — the portal manages active/trialing/
  past_due/incomplete/paused), `'play_managed'` (entitled with no Stripe sub →
  Play Store, no Stripe portal), or `'subscribe'`.
- Bounded fallback: a portal `no_subscription` reply flips the view to the
  subscribe options (open-session/Play cases) instead of dead-ending.
- `runBillingAction` catches transport rejections and surfaces a recoverable
  message; error copy lives in pure `webBillingErrorMessage(reason)` (incl.
  `'network'`). Both helpers unit-tested (`test:unit` 50/50).
- Server truth (from committed `stripe.php` @ `8da3f68`): portal requires a
  non-`invalid` `fhc_stripe_subscriptions` row; checkout is blocked while an
  incomplete/past_due/paused sub exists. No server contract change was needed.

## 2026-12-12 — URL host guard moved to pure logic
- `isAllowedBillingUrl(url, host)` now lives in `billingLogic.ts` (pure, exported)
  and is imported by `billing.ts`. Exact-host + https only; rejects subdomain,
  suffix and userinfo spoofs. Unit-tested (part of `test:unit` 55/55). Behaviour
  of the checkout/portal redirect is unchanged — this only makes the guard testable.

## 2026-12-12 — Codex: authorized checkout wording deployment
- Tracey requested change+deploy after inbox review. Based on client1eb4660; web pending label Checkout awaiting completion; checkout_pending message explains same-plan resume and expiry up to1hour from creation. Native label retained; existing assertion updated.55unit/typecheck/build pass. Static staging78hashes verified, authenticated label seen. PatchSHA2560AEE6BEFF92BCC2CC4FB9F291B2AFA6234AAED4F27D774C2AD0EE6E20B5A47CA; release345D1912057780E8745BF8DA91FFEAEBE83A0F8FB17CCE77CE9304F2D321D687. Source edits uncommitted; preserve unrelated files. Server/config/DB unchanged.

