# Family Hub Stripe server candidate

Local implementation of billing contract v0.4. Android remains consumption-only; these commerce endpoints are for the website. Desktop commerce is unchanged.

## Interface

- GET /api/family/billing adds pending and stripe_enabled; grants contains granting providers only. Any active provider wins over pending.
- POST /api/family/billing/stripe/checkout accepts only plan=monthly or yearly. Adult family session, CSRF and rate limit required. Server catalog sets USD 9.99 monthly / 99.99 yearly. First eligible monthly subscription gets seven days; yearly gets no trial.
- POST /api/family/billing/stripe/portal accepts an empty object and uses the family's durable Stripe customer binding.
- POST /api/family/billing/stripe/webhook validates the raw signature and pinned API version before using a durable event inbox. Current Stripe objects are retrieved before applying access.
- POST /api/billing/stripe/reconcile requires X-Reconcile-Key, a private random secret of at least 32 characters. Schedule every minute over HTTPS; never expose the secret to frontend code or URLs. Each run handles up to 50 due events and 50 due families. Inspect failed counts and event states.

## Deployment prerequisites (not performed)

Apply sql/mariadb114_stripe_billing.sql before deploying the PHP bundle. Its idempotent managed_verified column addition defaults old v0.3 rows to unverified, so they cannot grant until refreshed through v0.4 checks. The release packager includes both api/index.php and api/stripe.php. Configure secrets outside the web root using config.template.php. Empty credentials/catalog disable Stripe. Configure account ID, distinct monthly/yearly prices, fixed HTTPS return URLs, restricted TEST API key and webhook signing secret. Require managed_payments=true and tax_code=txcd_10103000. Key permissions: Customers/Checkout Sessions/Customer Portal Write; Prices/Plans, Subscriptions, Invoices, Products and Connected Accounts Read (account identity verification). Pin both REST requests and webhook destination to 2026-11-18.endive. Never put secrets into Git or client code.

Use a restricted key with the minimum read/create permissions for account, prices, customers, checkout sessions, subscriptions, invoices and portal sessions. Configure the customer portal to avoid unsupported price changes; reconciliation accepts only the price reserved at checkout. Confirm the exact restricted-key permissions against a real Stripe sandbox.

Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired, customer.subscription.created/updated/deleted, invoice.paid, invoice.payment_failed, charge.refunded, charge.dispute.created and radar.early_fraud_warning.created. Checkout return navigation never grants access.

## Access and recovery

Paid access derives from verified matching paid invoice lines, capped by the verified item period; trial access derives from the eligible reservation and bounded verified trial. Unpaid cycles do not extend access. Verified state older than 24 hours stops granting until refreshed. A paid provider remains independent of other providers.

Family locks, durable reservations and immutable Stripe idempotency keys prevent duplicate checkouts. Ambiguous remote results are recovered by querying sessions. Unresolved customer creation/reservations older than 23 hours stop new creation and require operator investigation; do not delete reservations or blindly retry with new keys. Inspect Stripe objects and ownership before any manual repair.

Events retry with bounded attempts: after 20 attempts or seven days they become failed and require review. Refund, dispute and early fraud events enter review_required without automatic revocation. Monitor both queues. A final owner-approved refund/dispute/revocation policy is required before production. Pending UI state expires after 24 hours; scheduler health must be monitored.

## Validation and activation limits

Tests use real MariaDB 11.4 and PHP HTTP routes with a synthetic loopback Stripe service. This checks application behavior but does not certify real Stripe API compatibility or hosted checkout. Real Stripe sandbox checkout, trial, renewal, portal, webhook delivery/retry and restricted-key permissions remain required before activation.

Live keys are disabled unless live_activation_approved is explicitly true. Leave it false pending completed candidate-path sandbox verification and owner approval. Managed Payments is required on checkout creation and every session/subscription refresh: enabled=true, automatic_tax.enabled=true, and liability.type=stripe. A failed provenance check clears existing grant proof; there is no fallback to ordinary Checkout. Product expansion must confirm active product, matching mode and personal-use SaaS category txcd_10103000. Do not separately pass ordinary automatic_tax: Managed Payments governs covered indirect taxes. Validate coverage and commercial eligibility before live activation; do not infer all business tax obligations are transferred.

The REST form normalizer recursively emits true/false literal strings. Local fake-provider tests enforce the same serialization requirement found by real API probes. Portal creation refreshes the durable family's subscriptions before providing the bound portal URL.

Real restricted-test-key provider probes verified reads/customer creation/Managed Payments monthly trial request and yearly session creation/idempotent replay/portal creation; sessions remain open and unpaid. These are not candidate-route purchase or renewal acceptance. Hosted completion, actual trial boundaries and renewal, portal cancel/payment update, and signed delivered webhook through the full candidate still require verification. Browser access is unavailable and the prior local listener start was rejected by automatic policy; no equivalent bypass was attempted. No live credentials, deployment or Play Console changes were performed.
