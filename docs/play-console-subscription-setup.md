# Family Hub Connect — Play Console subscription setup

**Status:** pricing LOCKED 2026-12-10. Products not yet created in Play Console.
**App:** Family Hub Connect (`online.familyhubconnect.app`)

Prices below are **flat per family** (unlimited family members — not per seat).
The IDs are shared across three systems and MUST be identical in all three:
Play Console · server `play.products` allow-list · web `src/config/billing.ts`.

## Product tree

```
Subscription product:  family_hub_premium
├─ Base plan:  premium-monthly   auto-renewing · P1M · $9.99/mo
│   └─ Offer:  premium-monthly-trial   free trial · 7 days · new subscribers
└─ Base plan:  premium-yearly    auto-renewing · P1Y · $99.99/yr  (~2 months free)
```

Value framing (for the store listing / marketing): $9.99 for a whole family of 6
is **$1.67 per person** — vs. a $4.99-per-child model (~$30 for six).

## Play Console → Monetize with Play → Subscriptions → Create subscription

### Subscription
| Field | Value |
|---|---|
| Product ID | `family_hub_premium` — **permanent, cannot change after save** |
| Name (internal) | Family Hub Premium |
| Benefits | e.g. "One price for your whole family", "All premium features", "Unlimited family members" |

### Base plan — `premium-monthly`
| Field | Value |
|---|---|
| Base plan ID | `premium-monthly` — **permanent** |
| Type | Auto-renewing |
| Billing period | Monthly (P1M) |
| Price | **$9.99 / month** |
| Grace period | 7 days |
| Account hold | Enabled (default) |
| Tax / availability | per app defaults |

### Base plan — `premium-yearly`
| Field | Value |
|---|---|
| Base plan ID | `premium-yearly` — **permanent** |
| Type | Auto-renewing |
| Billing period | Yearly (P1Y) |
| Price | **$99.99 / year** |
| Grace period | 14 days |

### Offer — `premium-monthly-trial` (on `premium-monthly`)
| Field | Value |
|---|---|
| Offer ID | `premium-monthly-trial` — **permanent** |
| Phase | Free trial |
| Trial length | **7 days** |
| Eligibility | New customers who have not used a trial |
| Offer tags | `trial` |

## Server allow-list (`play.products`) — Codex / server branch owns the exact encoding
Closed map `{productId -> {basePlanId -> [offerId]}}` (contract v1.0). `null` = the
base plan itself (no offer). Anything not in the map → `product_not_allowed` at launch.

```
family_hub_premium:
  premium-monthly: [null, "premium-monthly-trial"]
  premium-yearly:  [null]
```

## Web config (`src/config/billing.ts`)
Already set to the final IDs/labels (prices are NOT hardcoded — the app reads them
from Google Play via `getSubscriptions` at runtime). To point a staging build at a
different product set without a code change, set `VITE_BILLING_CATALOG` to:

```json
[
  {"productId":"family_hub_premium","basePlanId":"premium-monthly","label":"Family Hub Premium — Monthly","blurb":"Your whole family, one price. Billed monthly, cancel anytime."},
  {"productId":"family_hub_premium","basePlanId":"premium-yearly","label":"Family Hub Premium — Yearly","blurb":"Best value — about two months free. Billed yearly."}
]
```

The free trial surfaces automatically through the monthly base plan's offers at
runtime. The client **prefers the trial offer** for an eligible new user
(`selectBestOffer`): Google only returns offers the user is eligible for, so when
the trial offer is present the app selects it, shows "7-day free trial → then
$9.99/month", and resolves the offer BEFORE calling `launch` so the launch ref is
bound to the exact offer purchased (avoids server `launch_mismatch`).

## Go-live gates (not pricing decisions — just required flags/steps)
1. Merchant/payments profile active; Tax & compliance for subscriptions completed.
2. A **signed AAB on the Internal testing track** (keystore held by Tracey; never
   stored by Claude). Products cannot be purchased without a released build.
3. Activate the subscription + base plans + offer in Console.
4. Verify end to end on a device (real purchase) — currently NOT_RUN.

## Raising prices later
Lowering a subscription price is easy; **raising** it for existing subscribers is a
notice-and-consent process in Play. $9.99/$99.99 is intentionally a floor we won't
need to walk back.

## Related / out of scope here
Reloadable cards, digital wallet, and family-banking money-loading are a **separate
feature on Stripe** (sandbox set up; service applied for). Real-money / stored-value
must NOT use Play Billing — Play's policy requires an alternative payment rail for
it, so Stripe is the correct (and required) path, kept entirely separate from this
Play subscription. Surfaced in-app as "coming soon" until it ships.

## Store listing copy (LOCKED 2026-12-10 — Premium = the whole experience)

Premium unlocks the full Family Hub experience for the whole family; an
"ultra-premium" add-on tier is planned for later (not part of this product).

**Subscription name** (Play max 55): `Family Hub Premium`

**Benefit bullets** (Play: up to 4, max 40 chars each):
1. `One price for your whole family`
2. `Unlimited family members`
3. `All your family tools in one app`
4. `Private space built for families`

**Short description** (store listing short, max 80):
`One simple plan for your whole family — all of Family Hub, no per-child fees.`

**Full description** (store listing body / reusable in-app):
Family Hub Premium unlocks the full Family Hub experience for everyone under your
roof — one flat price, no per-child fees, and no cap on how many family members you
add. Keep the whole family organized, connected, and safe with shared tools made
for parents and kids alike. Try it free for 7 days, and cancel anytime.
