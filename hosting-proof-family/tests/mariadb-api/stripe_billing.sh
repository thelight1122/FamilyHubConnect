#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/lib.sh"
HERE="$(cd "$(dirname "$0")" && pwd)"
G="$FAKE_STRIPE_DIR"
GP="$(cd "$G" && (pwd -W 2>/dev/null || pwd))"
fx() { php "$HERE/stripe_fixture.php" "$GP" "$@"; }
patch() { fx patch "$1" "$2" "$3"; }
checkout() { req "$1" POST /api/family/billing/stripe/checkout "{\"plan\":\"${2:-monthly}\"}"; }
sid() { printf '%s' "$1" | sed 's@.*/@@'; }
uid() { sql "select id from fhc_users where email='$1'"; }
event() { # event id, type, object id, optional bad signature or old timestamp
  local payload signature timestamp
  timestamp=$(date +%s); [[ "${4:-}" == old ]] && timestamp=$((timestamp-1000))
  [[ "${4:-}" == future ]] && timestamp=$((timestamp+1000))
  payload=$(php -r '$e=["id"=>$argv[1],"type"=>$argv[2],"livemode"=>false,"api_version"=>"2026-11-18.endive","data"=>["object"=>["id"=>$argv[3]]]];
    if($argv[4]==="live")$e["livemode"]=true;if($argv[4]==="account")$e["account"]="acct_Foreign";if($argv[4]==="version")$e["api_version"]="old";echo json_encode($e);' "$1" "$2" "$3" "${4:-}")
  signature=$(printf '%s' "$payload" | php -r 'echo hash_hmac("sha256",$argv[1].".".stream_get_contents(STDIN),getenv("STRIPE_WEBHOOK_SECRET"));' "$timestamp")
  [[ "${4:-}" == bad ]] && signature=bad
  STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/family/billing/stripe/webhook" -H 'Content-Type: application/json' -H "Stripe-Signature: t=$timestamp,v1=$signature" --data "$payload")
  BODY=$(cat "$TMPBODY")
}
FUTURE=$(($(date +%s)+2592000)); LATER=$((FUTURE+2592000)); TRIAL=$(($(date +%s)+604800))
echo "Stripe account families and access controls"
req s1 POST /api/auth/signup '{"email":"stripe.a@test.local","password":"parentpass1","displayName":"Stripe A"}'
req s1 POST /api/family '{"name":"Stripe A","displayName":"A"}'; FAM_A=$(jget family_id)
req s1 POST /api/family/children/login '{"displayName":"Kid","username":"stripekid","password":"kidpass123","confirmed13":true}'
req sk POST /api/auth/login '{"identifier":"stripekid","password":"kidpass123"}'
req s2 POST /api/auth/signup '{"email":"stripe.b@test.local","password":"parentpass2","displayName":"Stripe B"}'
req s2 POST /api/family '{"name":"Stripe B","displayName":"B"}'; FAM_B=$(jget family_id)
req s1 GET /api/family/billing
check "Stripe enabled but no access by config alone" false "$(jget entitled)"
check "browser capability flag" true "$(jget stripe_enabled)"
checkout anon
check "anonymous checkout denied" 401 "$STATUS"
checkout sk
check "child checkout denied" 403 "$STATUS"
req s1 POST /api/family/billing/stripe/checkout '{"plan":"foreign"}'
check "unknown plan denied" invalid_plan "$(jget error)"
req s1 POST /api/family/billing/stripe/checkout '{"plan":"monthly","price":"price_Foreign"}'
check "client cannot choose a price" invalid_request "$(jget error)"
req s1 POST /api/family/billing/stripe/portal '{}'
check "portal without subscription denied" no_subscription "$(jget error)"
req sk POST /api/family/billing/stripe/portal '{}'
check "child portal denied" 403 "$STATUS"
curl -s -o "$TMPBODY" -X POST "$BASE/api/family/billing/stripe/checkout" -H "Cookie: fhc_test_session=${TOK[s1]}" -H 'Content-Type: application/json' --data '{"plan":"monthly"}'
BODY=$(cat "$TMPBODY");check "missing CSRF denied" invalid_csrf "$(jget error)"

echo "Checkout reservation and trial"
checkout s1; check "monthly checkout created" 200 "$STATUS"; URL_A=$(jget url); SID_A=$(sid "$URL_A")
check "URL is hosted Stripe" 1 "$(grep -c '^https://checkout.stripe.com/' <<<"$URL_A")"
checkout s1;check "retry reuses same checkout" "$URL_A" "$(jget url)"
check "one durable reservation" 1 "$(sql "select count(*) from fhc_stripe_checkouts where family_id='$FAM_A'")"
check "one remote checkout" 1 "$(cat "$G/counter_cs_test_")"
check "trial request is seven days" 7 "$(php -r '$j=json_decode(file_get_contents($argv[1]),true);echo $j["subscription_data"]["trial_period_days"]??0;' "$GP/request_$SID_A.json")"
checkout s1 yearly;check "another plan cannot race open session" checkout_pending "$(jget error)"
req s1 GET /api/family/billing
check "open checkout is pending" true "$(jget pending)"
check "open checkout grants nothing" false "$(jget entitled)"
check "pending not in grants" 0 "$(php -r '$j=json_decode(stream_get_contents(STDIN),true);echo count($j["grants"]);' <<<"$BODY")"
event evt_bad checkout.session.completed "$SID_A" bad
check "forged signature denied" 400 "$STATUS"
event evt_old checkout.session.completed "$SID_A" old
check "stale signature denied" 400 "$STATUS"
check "bad signatures never queued" 0 "$(sql 'select count(*) from fhc_stripe_events')"
event evt_future checkout.session.completed "$SID_A" future
check "future signature denied" 400 "$STATUS"
event evt_live checkout.session.completed "$SID_A" live
check "event environment must match" stripe_mode_mismatch "$(jget error)"
event evt_account checkout.session.completed "$SID_A" account
check "event account must match" invalid_event "$(jget error)"
event evt_version checkout.session.completed "$SID_A" version
check "webhook API version pinned" invalid_event "$(jget error)"

fx complete "$SID_A" sub_A trialing "$TRIAL" "$TRIAL"
patch in_sub_A amount_paid 0
event evt_trial checkout.session.completed "$SID_A"
check "signed webhook needs no browser session" 200 "$STATUS"
req s1 GET /api/family/billing
check "verified trial grants" true "$(jget entitled)"
check "grant provider Stripe" stripe "$(jget grants.0.provider)"
check "active wins over pending" false "$(jget pending)"
check "zero-dollar trial invoice stores no paid-through" 1 "$(sql 'select paid_until is null from fhc_stripe_subscriptions where subscription_id="sub_A"')"
check "zero-dollar trial keeps trialing grant" TRIALING "$(jget grants.0.state)"
check "zero-dollar trial grant uses trial bound" "$(sql 'select trial_until from fhc_stripe_subscriptions where subscription_id="sub_A"')" "$(jget until)"
event evt_trial checkout.session.completed "$SID_A"
check "duplicate is idempotent" duplicate "$(jget status)"
event evt_trial customer.subscription.updated sub_A
check "event ID cannot be reused with different content" event_conflict "$(jget error)"
check "single subscription row" 1 "$(sql 'select count(*) from fhc_stripe_subscriptions')"
checkout s1;check "cannot purchase twice while entitled" already_entitled "$(jget error)"
req s1 POST /api/family/billing/stripe/portal '{}';check "bound browser portal" 200 "$STATUS"
check "portal URL allow-listed" 1 "$(grep -c '^https://billing.stripe.com/' <<<"$(jget url)")"

echo "Paid-through and out-of-order reconciliation"
fx complete "$SID_A" sub_A active "$FUTURE" 0
event evt_paid invoice.paid in_sub_A
check "paid invoice reconciles" 200 "$STATUS"
req s1 GET /api/family/billing; PAID_UNTIL=$(jget until)
check "active paid subscription grants" true "$(jget entitled)"
check "positive invoice advances same subscription paid-through" 1 "$(sql 'select paid_until > trial_until or (paid_until is not null and trial_until is null) from fhc_stripe_subscriptions where subscription_id="sub_A"')"
patch sub_A status '"past_due"'
patch sub_A items.data.0.current_period_end "$LATER"
event evt_failed invoice.payment_failed in_sub_A
req s1 GET /api/family/billing
check "unpaid new cycle cannot extend access" "$PAID_UNTIL" "$(jget until)"
check "already paid access retained to earned boundary" true "$(jget entitled)"
patch sub_A status '"canceled"'
event evt_stale customer.subscription.updated sub_A
req s1 GET /api/family/billing
check "stale event uses current canceled state" false "$(jget entitled)"
check "terminal state not pending" false "$(jget pending)"
sql "delete from fhc_billing_attempts where kind like 'stripe_%'"
checkout s1; check "canceled family may resubscribe" 200 "$STATUS"; SID_A2=$(sid "$(jget url)")
check "trial cannot repeat after subscription" 0 "$(php -r '$j=json_decode(file_get_contents($argv[1]),true);echo $j["subscription_data"]["trial_period_days"]??0;' "$GP/request_$SID_A2.json")"

echo "Yearly and ownership"
checkout s2 yearly;check "yearly checkout created" 200 "$STATUS"; SID_B=$(sid "$(jget url)")
check "yearly never gets trial" 0 "$(php -r '$j=json_decode(file_get_contents($argv[1]),true);echo $j["subscription_data"]["trial_period_days"]??0;' "$GP/request_$SID_B.json")"
fx complete "$SID_B" sub_B active "$FUTURE" 0
patch "$SID_B" metadata.family_id "\"$FAM_A\""
event evt_foreign checkout.session.completed "$SID_B"
check "metadata cannot reassign family" owner_mismatch "$(jget error)"
check "foreign update creates no subscription" 0 "$(sql "select count(*) from fhc_stripe_subscriptions where subscription_id='sub_B'")"
patch "$SID_B" metadata.family_id "\"$FAM_B\""
event evt_B checkout.session.completed "$SID_B";check "correct binding succeeds" 200 "$STATUS"
req s2 GET /api/family/billing;check "B receives own paid access" true "$(jget entitled)"
req s1 GET /api/family/billing;check "A gets no B entitlement" false "$(jget entitled)"
patch sub_B items.data.0.quantity 2
event evt_two customer.subscription.updated sub_B
req s2 GET /api/family/billing;check "two-item quantity grants nothing" false "$(jget entitled)"
patch sub_B items.data.0.quantity 1
patch sub_B items.data.0.price.id '"price_Foreign"'
event evt_price customer.subscription.updated sub_B
req s2 GET /api/family/billing;check "unlisted price cannot grant" false "$(jget entitled)"
patch sub_B items.data.0.price.id '"price_Yearly"'
event evt_restore customer.subscription.updated sub_B
req s2 GET /api/family/billing;check "valid paid state restores" true "$(jget entitled)"

echo "Durable outage recovery, expiry and risks"
touch "$G/down"
event evt_outage customer.subscription.updated sub_B
check "provider outage retryable" 503 "$STATUS"
check "event retained pending" pending "$(sql "select state from fhc_stripe_events where event_id='evt_outage'")"
rm "$G/down"
sql "update fhc_stripe_events set next_attempt_at=utc_timestamp() where event_id='evt_outage'"
STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/stripe/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY")
check "private reconciliation succeeds" 200 "$STATUS"
check "durable event recovered" done "$(sql "select state from fhc_stripe_events where event_id='evt_outage'")"
STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/stripe/reconcile")
check "reconcile secret required" 401 "$STATUS"
event evt_refund charge.refunded ch_test
check "risk event durably acknowledged" 200 "$STATUS"
check "risk policy not silently invented" review_required "$(sql "select state from fhc_stripe_events where event_id='evt_refund'")"
sql "update fhc_stripe_subscriptions set checked_at=utc_timestamp()-interval 2 day where subscription_id='sub_B'"
req s2 GET /api/family/billing;check "stale verified state fails closed" false "$(jget entitled)"
event evt_fresh customer.subscription.updated sub_B
req s2 GET /api/family/billing;check "current reconciliation refreshes state" true "$(jget entitled)"
sql "update fhc_stripe_subscriptions set paid_until=utc_timestamp()-interval 1 minute where subscription_id='sub_B'"
req s2 GET /api/family/billing;check "paid-through expiry enforced without webhook" false "$(jget entitled)"

echo "Ambiguous creation, expiry, environment and contention"
req s3 POST /api/auth/signup '{"email":"stripe.c@test.local","password":"parentpass3","displayName":"Stripe C"}'
req s3 POST /api/family '{"name":"Stripe C","displayName":"C"}';FAM_C=$(jget family_id)
BEFORE=$(cat "$G/counter_cs_test_")
touch "$G/drop_checkout_response"
checkout s3;check "ambiguous provider response is retryable" 503 "$STATUS"
check "reservation survives ambiguous response" creating "$(sql "select state from fhc_stripe_checkouts where family_id='$FAM_C'")"
rm "$G/drop_checkout_response"
checkout s3;check "retry recovers created remote session" 200 "$STATUS"; SID_C=$(sid "$(jget url)")
check "ambiguity did not create two sessions" "$((BEFORE+1))" "$(cat "$G/counter_cs_test_")"
patch "$SID_C" url '"https://foreign.test/pay"'
checkout s3;check "provider redirect URL restricted" invalid_stripe_url "$(jget error)"
patch "$SID_C" url "\"https://checkout.stripe.com/c/pay/$SID_C\""
patch "$SID_C" status '"expired"'
checkout s3;check "expired reservation safely replaced" 200 "$STATUS"; SID_C2=$(sid "$(jget url)")
check "expired remote session recorded" expired "$(sql "select state from fhc_stripe_checkouts where session_id='$SID_C'")"
check "abandoned trial remains eligible after provider confirms expiry" 7 "$(php -r '$j=json_decode(file_get_contents($argv[1]),true);echo $j["subscription_data"]["trial_period_days"]??0;' "$GP/request_$SID_C2.json")"
BEFORE=$(cat "$G/counter_cs_test_")
LOCK="fhc_stripe_$(printf 'family:%s' "$FAM_C" | sha256sum | cut -c1-48)"
docker exec "$CONTAINER" mariadb -uroot -prootpw -e "SELECT GET_LOCK('$LOCK', 0), SLEEP(4)" >/dev/null &
HOLD=$!;sleep 1
checkout s3;check "contended family creation fails closed" busy_retry "$(jget error)"
wait "$HOLD"
check "contention creates no remote session" "$BEFORE" "$(cat "$G/counter_cs_test_")"
touch "$G/wrong_account"
checkout s3;check "wrong Stripe account fails closed" stripe_account_mismatch "$(jget error)"
rm "$G/wrong_account"
fx complete "$SID_C2" sub_C active "$FUTURE" 0
patch sub_C livemode true
event evt_mode checkout.session.completed "$SID_C2"
check "test/live object mismatch rejected" stripe_mode_mismatch "$(jget error)"
check "wrong mode grants no row" 0 "$(sql "select count(*) from fhc_stripe_subscriptions where subscription_id='sub_C'")"
patch sub_C livemode false
event evt_C checkout.session.completed "$SID_C2"
req s3 GET /api/family/billing;check "correct environment verified" true "$(jget entitled)"
patch sub_C status '"past_due"'
sql "update fhc_stripe_subscriptions set paid_until=utc_timestamp()-interval 1 minute where subscription_id='sub_C'"
# The old paid invoice also expires, so the provider cannot re-prove current access.
patch in_sub_C lines.data.0.period.end "$(($(date +%s)-60))"
event evt_C_past customer.subscription.updated sub_C
req s3 GET /api/family/billing;check "unpaid subscription is not granting" false "$(jget entitled)"
check "payment retry is pending" true "$(jget pending)"
sql "update fhc_stripe_subscriptions set pending_until=utc_timestamp()-interval 1 minute where subscription_id='sub_C'"
event evt_C_repeat customer.subscription.updated sub_C
req s3 GET /api/family/billing;check "repeated notification cannot extend pending indefinitely" false "$(jget pending)"

echo "Independent provider grant survives Stripe cancellation"
sql "insert into fhc_play_purchases (token_hash,purchase_token,family_id,purchaser_user_id,launch_ref,product_id,base_plan_id,state,expiry_at,acknowledged)
values (sha2('stripe_cross_provider',256),'stripe_cross_provider','$FAM_C','$(uid stripe.c@test.local)','00000000000000000000000000000000','family_hub_premium','premium-monthly','SUBSCRIPTION_STATE_ACTIVE','2031-01-01 00:00:00',1)"
patch sub_C status '"canceled"'
event evt_C_cancel customer.subscription.deleted sub_C
req s3 GET /api/family/billing;check "Stripe cancellation preserves other-provider access" true "$(jget entitled)"
check "remaining grant belongs to Play" play "$(jget grants.0.provider)"
check "active provider beats pending" false "$(jget pending)"
check "no secrets in family billing response" 0 "$(grep -cE 'rk_test_|whsec_|cus_|sub_' <<<"$BODY")"

echo "Awaiting payment and missed-webhook reconciliation"
req s4 POST /api/auth/signup '{"email":"stripe.d@test.local","password":"parentpass4","displayName":"Stripe D"}'
req s4 POST /api/family '{"name":"Stripe D","displayName":"D"}'; FAM_D=$(jget family_id)
checkout s4 yearly;SID_D=$(sid "$(jget url)")
fx complete "$SID_D" sub_D active 0 0
event evt_D checkout.session.completed "$SID_D"
req s4 GET /api/family/billing
check "active status without paid invoice cannot grant" false "$(jget entitled)"
check "awaiting paid proof is pending" true "$(jget pending)"
fx complete "$SID_D" sub_D active "$FUTURE" 0
patch in_sub_D customer '"cus_Foreign"'
event evt_D_foreign invoice.paid in_sub_D
req s4 GET /api/family/billing;check "foreign invoice cannot establish payment" false "$(jget entitled)"
CUSTOMER_D=$(sql "select customer_id from fhc_stripe_customers where family_id='$FAM_D'")
patch in_sub_D customer "\"$CUSTOMER_D\""
sql "update fhc_stripe_customers set reconcile_after=utc_timestamp() where family_id='$FAM_D'"
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/stripe/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY"
req s4 GET /api/family/billing;check "missed payment webhook recovered by scheduled check" true "$(jget entitled)"
patch sub_D cancel_at_period_end true
event evt_D_cancelend customer.subscription.updated sub_D
req s4 GET /api/family/billing;check "cancel at period end retains earned access" true "$(jget entitled)"
check "paid access contains no pending flag" false "$(jget pending)"
S4=$(uid stripe.d@test.local)
for _ in $(seq 1 10); do sql "insert into fhc_billing_attempts (user_id,kind,at) values ('$S4','stripe_portal',utc_timestamp())";done
req s4 POST /api/family/billing/stripe/portal '{}';check "Stripe portal rate reservation enforced" 429 "$STATUS"
echo "Managed Payments v0.4 provenance"
check "request carries literal managed flag" true "$(php -r '$j=json_decode(file_get_contents($argv[1]),true);echo $j["managed_payments"]["enabled"]??"missing";' "$GP/request_$SID_D.json")"
sql "update fhc_stripe_subscriptions set managed_verified=0 where subscription_id='sub_D'"
req s4 GET /api/family/billing;check "old unverified grant fails closed" false "$(jget entitled)"
event evt_D_reverify customer.subscription.updated sub_D
req s4 GET /api/family/billing;check "fresh MP verification restores paid grant" true "$(jget entitled)"
patch "$SID_D" managed_payments.enabled false
event evt_D_nonmp checkout.session.completed "$SID_D";check "non-MP session rejected" managed_payments_required "$(jget error)"
req s4 GET /api/family/billing;check "non-MP requery clears prior grant" false "$(jget entitled)"
patch "$SID_D" managed_payments.enabled true
patch sub_D automatic_tax.liability.type '"self"'
event evt_D_self customer.subscription.updated sub_D
req s4 GET /api/family/billing;check "merchant liable subscription cannot grant" false "$(jget entitled)"
patch sub_D automatic_tax.liability.type '"stripe"'
event evt_D_stripe customer.subscription.updated sub_D
req s4 GET /api/family/billing;check "verified Stripe liability recovers" true "$(jget entitled)"
patch price_Yearly product.tax_code '"txcd_Wrong"'
event evt_D_category customer.subscription.updated sub_D
req s4 GET /api/family/billing;check "wrong product tax category clears grant" false "$(jget entitled)"
patch price_Yearly product.tax_code '"txcd_10103000"'
event evt_D_category_fixed customer.subscription.updated sub_D
req s4 GET /api/family/billing;check "correct category recovers" true "$(jget entitled)"
finish
