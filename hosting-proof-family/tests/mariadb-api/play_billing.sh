#!/usr/bin/env bash
# Google Play subscriptions against a fake Google (fake_google.php), following the
# shared fixtures PLAY-BILLING-FIXTURES-v0.1 (F-numbers below). The family owns the
# subscription; the server checks every purchase with Google before granting it.
source "$(dirname "$0")/lib.sh"
G="$FAKE_GOOGLE_DIR"
FUTURE=2031-01-01T00:00:00Z; LATER=2032-06-01T00:00:00Z; PAST=2020-01-01T00:00:00Z
uid() { sql "select id from fhc_users where email='$1' or username='$1'"; }
# gsub TOKEN STATE EXPIRY ACK(0|1) LAUNCHREF [PRODUCT] [BASEPLAN] [LINKED] [ITEMS] [OFFER]
gsub() {
  php -r '[$_, $dir, $tok, $state, $exp, $ack, $ref, $prod, $base, $linked, $items] = $argv;
    $li = ["productId" => $prod, "expiryTime" => $exp, "offerDetails" => ["basePlanId" => $base]];
    if (($argv[11] ?? "") !== "") $li["offerDetails"]["offerId"] = $argv[11];
    $s = ["subscriptionState" => "SUBSCRIPTION_STATE_$state",
      "acknowledgementState" => $ack === "1" ? "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" : "ACKNOWLEDGEMENT_STATE_PENDING",
      "externalAccountIdentifiers" => ["obfuscatedExternalAccountId" => $ref], "lineItems" => array_fill(0, (int)$items, $li)];
    if ($linked !== "") $s["linkedPurchaseToken"] = $linked;
    file_put_contents("$dir/sub_" . hash("sha256", $tok) . ".json", json_encode($s));' \
    "$G" "$1" "$2" "$3" "$4" "$5" "${6:-premium_monthly}" "${7:-monthly}" "${8:-}" "${9:-1}" "${10:-}"
}
verify() { req "$1" POST /api/family/billing/play/verify "{\"purchaseToken\":\"$2\"}"; }
launch() { req "$1" POST /api/family/billing/play/launch "{\"productId\":\"${2:-premium_monthly}\",\"basePlanId\":\"${3:-monthly}\"}"; }
queries() { grep -c "GET .*/tokens/$1\$" "$G/requests.log" || true; }
acks() { grep -c "POST .*/tokens/$1:acknowledge" "$G/requests.log" || true; }
row() { sql "select $2 from fhc_play_purchases where token_hash=sha2('$1',256)"; }
# rtdn MSGID TOKEN [AUDIENCE] -> a signed Pub/Sub push, as Google would send it.
rtdn() {
  local aud=${3:-$RTDN_AUDIENCE} now; now=$(date +%s)
  local h c sig data
  h=$(printf '{"alg":"RS256","kid":"kid-test","typ":"JWT"}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')
  c=$(printf '{"iss":"https://accounts.google.com","aud":"%s","email":"push@test.iam.gserviceaccount.com","email_verified":true,"iat":%s,"exp":%s}' "$aud" "$now" "$((now+3600))" | openssl base64 -A | tr '+/' '-_' | tr -d '=')
  sig=$(printf '%s.%s' "$h" "$c" | openssl dgst -sha256 -sign "$G/rtdn.pem" | openssl base64 -A | tr '+/' '-_' | tr -d '=')
  data=$(printf '{"version":"1.0","packageName":"online.familyhubconnect.app","subscriptionNotification":{"notificationType":4,"purchaseToken":"%s"}}' "$2" | openssl base64 -A)
  STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/play/rtdn" -H "Authorization: Bearer $h.$c.$sig" \
    -H 'Content-Type: application/json' --data "{\"message\":{\"messageId\":\"$1\",\"data\":\"$data\"},\"subscription\":\"projects/p/subscriptions/s\"}")
  BODY=$(cat "$TMPBODY")
}

echo "Family A (owner, second adult, child), family B"
req a1 POST /api/auth/signup '{"email":"bill.a1@test.local","password":"parentpass1","displayName":"Ana"}'
req a1 POST /api/family '{"name":"Billing A","displayName":"Ana"}'
FAM_A=$(jget family_id)
req a1 POST /api/family/children/login '{"displayName":"Kid","username":"kid.bill","password":"kidpass123","confirmed13":true}'
req kid POST /api/auth/login '{"identifier":"kid.bill","password":"kidpass123"}'
req a2 POST /api/auth/signup '{"email":"bill.a2@test.local","password":"parentpass2","displayName":"Ben"}'
sql "insert into fhc_family_members (family_id, user_id, role, display_name) values ('$FAM_A', '$(uid bill.a2@test.local)', 'adult', 'Ben')"
req b1 POST /api/auth/signup '{"email":"bill.b1@test.local","password":"parentpass3","displayName":"Bo"}'
req b1 POST /api/family '{"name":"Billing B","displayName":"Bo"}'
FAM_B=$(jget family_id)
req nobody GET /api/health
check "health says Play billing is configured" true "$(jget billing.play_configured)"

echo "Launch"
req a1 GET /api/family/billing
check "a new family is not subscribed" false "$(jget entitled)"
check "Play billing shows as on" true "$(jget play_enabled)"
req kid GET /api/family/billing
check "a child can see the family's status" 200 "$STATUS"
launch kid
check "F31 a child cannot start a purchase" 403 "$STATUS"
launch a1 premium_lifetime monthly
check "a product not in config is refused" product_not_allowed "$(jget error)"
launch a1 premium_monthly yearly
check "a base plan not in config is refused" product_not_allowed "$(jget error)"
launch a1
check "an adult gets a launch reference" 200 "$STATUS"
REF_A=$(jget launchRef)
check "the reference is opaque (32 hex)" 1 "$(grep -cE '^[0-9a-f]{32}$' <<<"$REF_A")"
check "it contains no family or user id" 0 "$(grep -c -e "$FAM_A" -e "$(uid bill.a1@test.local)" <<<"$REF_A")"
launch b1
REF_B=$(jget launchRef)

echo "Verify"
gsub tok_pending PENDING "$FUTURE" 0 "$REF_A"
verify a1 tok_pending
check "F02 a pending purchase grants nothing" pending "$(jget status)"
check "F02 and is not acknowledged" 0 "$(acks tok_pending)"
check "F02 the family is still not subscribed" false "$(jget entitled)"
gsub tok_1 ACTIVE "$FUTURE" 0 "$REF_A"
verify a1 tok_1
check "F01 an active purchase grants access" granted "$(jget status)"
check "F01 until its expiry" "2031-01-01 00:00:00" "$(jget until)"
check "F01 the family is subscribed" true "$(jget entitled)"
check "F01 acknowledged after being stored" 1 "$(acks tok_1)"
check "F01 recorded as acknowledged" 1 "$(row tok_1 acknowledged)"
check "F01 owned by the family" "$FAM_A" "$(row tok_1 family_id)"
check "F01 purchaser recorded" "$(uid bill.a1@test.local)" "$(row tok_1 purchaser_user_id)"
verify a1 tok_1
check "F05 verifying again is harmless" granted "$(jget status)"
check "F05 and does not acknowledge twice" 1 "$(acks tok_1)"
req a2 GET /api/family/billing
check "the other adult sees the subscription" true "$(jget entitled)"
verify b1 tok_1
check "F06 another family cannot claim the token" token_bound_elsewhere "$(jget error)"
check "F06 the token stays with family A" "$FAM_A" "$(row tok_1 family_id)"
req b1 GET /api/family/billing
check "F06 family B is not subscribed" false "$(jget entitled)"
gsub tok_wrongprod ACTIVE "$FUTURE" 0 "$REF_B" premium_lifetime monthly
verify b1 tok_wrongprod
check "F08 a product not in config is refused" product_not_allowed "$(jget error)"
gsub tok_two ACTIVE "$FUTURE" 0 "$REF_B" premium_monthly monthly "" 2
verify b1 tok_two
check "F09 two line items are refused, not the first taken" unexpected_product_cardinality "$(jget error)"
req b1 POST /api/family/billing/play/verify '{"purchaseToken":"tok_x","productIds":["premium_monthly","premium_yearly"]}'
check "F09 a client record with two products is refused" unexpected_product_cardinality "$(jget error)"
gsub tok_ownerB ACTIVE "$FUTURE" 0 "$REF_A"
verify b1 tok_ownerB
check "F10 a launch from another family is refused" owner_mismatch "$(jget error)"
check "F10 nothing recorded" "" "$(row tok_ownerB family_id)"
verify b1 tok_unknown
check "F07 a token Google doesn't know (e.g. another package) is refused" purchase_not_found "$(jget error)"
gsub tok_zero ACTIVE "$FUTURE" 0 "$REF_B" premium_monthly monthly "" 0
verify b1 tok_zero
check "F09b a purchase with no line items is refused" unexpected_product_cardinality "$(jget error)"
gsub tok_mis ACTIVE "$FUTURE" 0 "$REF_B" premium_yearly yearly
verify b1 tok_mis
check "F32 Google's product must match what was launched" launch_mismatch "$(jget error)"
req b1 POST /api/family/billing/play/verify '{"purchaseToken":"bad token/../x"}'
check "a malformed token is refused" invalid_token "$(jget error)"
launch a1
check "F25 a subscribed family cannot buy twice" already_entitled "$(jget error)"

echo "Acknowledgement"
gsub tok_7 ACTIVE "$FUTURE" 1 "$REF_B"
verify b1 tok_7
check "F11 already acknowledged by Google: granted" granted "$(jget status)"
check "F11 and not acknowledged again" 0 "$(acks tok_7)"
sql "delete from fhc_play_purchases where token_hash=sha2('tok_7',256)"
touch "$G/ack_fail"
gsub tok_8 ACTIVE "$FUTURE" 0 "$REF_B"
verify b1 tok_8
check "F12 acknowledgement failing still grants" granted "$(jget status)"
check "F12 recorded as not yet acknowledged" 0 "$(row tok_8 acknowledged)"
rm "$G/ack_fail"
STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: wrong")
check "reconcile needs its key" 401 "$STATUS"
STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY")
check "F12 reconciliation runs" 200 "$STATUS"
check "F12 and retries the acknowledgement" 1 "$(row tok_8 acknowledged)"

echo "Notifications"
BEFORE=$(queries tok_1)
rtdn m1 tok_1 https://wrong.example/endpoint
check "F16 a push with the wrong audience is refused" 401 "$STATUS"
check "F16 and Google is not asked" "$BEFORE" "$(queries tok_1)"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/billing/play/rtdn" -H 'Content-Type: application/json' --data '{}')
check "a push with no token is refused" 401 "$STATUS"
gsub tok_1 IN_GRACE_PERIOD "$LATER" 1 "$REF_A"
rtdn m1 tok_1
check "a signed push is accepted" 200 "$STATUS"
rtdn m1 tok_1
check "F13 the same message again is dropped" duplicate "$(jget status)"
check "F13 Google asked once" $((BEFORE+1)) "$(queries tok_1)"
check "F14/F19 state comes from asking Google (grace keeps access)" SUBSCRIPTION_STATE_IN_GRACE_PERIOD "$(row tok_1 state)"
req a1 GET /api/family/billing
check "F19 still subscribed in grace" true "$(jget entitled)"
rtdn m2 tok_unknown_rtdn
check "F15 a push for an unknown token decides no owner" unbound "$(jget status)"
check "F15 nothing recorded for it" "" "$(row tok_unknown_rtdn family_id)"
gsub tok_1 ON_HOLD "$LATER" 1 "$REF_A"
rtdn m3 tok_1
req a1 GET /api/family/billing
check "F20 account hold removes access" false "$(jget entitled)"
gsub tok_1 CANCELED "$LATER" 1 "$REF_A"
rtdn m4 tok_1
req a1 GET /api/family/billing
check "F21 canceled with paid time left keeps access" true "$(jget entitled)"
gsub tok_1 EXPIRED "$PAST" 1 "$REF_A"
rtdn m5 tok_1
req a1 GET /api/family/billing
check "F22/F23 expired or revoked ends access" false "$(jget entitled)"

echo "Plan change (linked token)"
gsub tok_1 ACTIVE "$FUTURE" 1 "$REF_A"
verify a1 tok_1
req a1 POST /api/family/billing/play/launch '{"productId":"premium_yearly","basePlanId":"yearly"}'
check "F25 a plan change without saying so is refused" already_entitled "$(jget error)"
req a1 POST /api/family/billing/play/launch '{"productId":"premium_monthly","basePlanId":"monthly","change":true}'
check "F38 a 'change' to the same plan is refused" already_entitled "$(jget error)"
req a1 POST /api/family/billing/play/launch '{"productId":"premium_yearly","basePlanId":"yearly","change":true}'
check "F38 a Play plan change gets its own launch" 200 "$STATUS"
REF_A=$(jget launchRef)
gsub tok_9 ACTIVE "$LATER" 0 "$REF_A" premium_yearly yearly tok_1
verify a1 tok_9
check "F17 the new plan is granted" granted "$(jget status)"
check "F17 the new token records what it replaced" 1 "$(row tok_9 "linked_from_hash = sha2('tok_1',256)")"
check "F17 old row marked superseded" 1 "$(row tok_1 superseded)"
check "F17 one grant, the yearly plan" premium_yearly "$(jget grants.0.product_id)"
gsub tok_10 ACTIVE "$LATER" 0 "$REF_B" premium_monthly monthly tok_9
verify b1 tok_10
check "F18 a linked token from another family is refused" token_bound_elsewhere "$(jget error)"

echo "Family keeps the subscription (owner decision)"
A1=$(uid bill.a1@test.local)
gsub tok_9 ACTIVE "$LATER" 1 "$REF_A" premium_yearly yearly tok_1
sql "update fhc_family_members set status='removed', removed_at=now() where family_id='$FAM_A' and user_id='$A1'"
req a2 GET /api/family/billing
check "F26 the family keeps access after the buyer leaves" true "$(jget entitled)"
sql "insert into fhc_family_members (family_id, user_id, role, display_name) values ('$FAM_B', '$A1', 'adult', 'Ana')"
verify a1 tok_9
check "F30 the buyer cannot move it to their new family" token_bound_elsewhere "$(jget error)"
check "F30 it stays with family A" "$FAM_A" "$(row tok_9 family_id)"
gsub tok_9 CANCELED "$LATER" 1 "$REF_A" premium_yearly yearly tok_1
STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY")
req a2 GET /api/family/billing
check "F27 the buyer cancels; family keeps the paid time" true "$(jget entitled)"
gsub tok_9 EXPIRED "$PAST" 1 "$REF_A" premium_yearly yearly tok_1
STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY")
req a2 GET /api/family/billing
check "F28 access ends with the paid period" false "$(jget entitled)"
launch a2
check "F29 another adult can subscribe" 200 "$STATUS"
REF_A2=$(jget launchRef)
gsub tok_20 ACTIVE "$FUTURE" 0 "$REF_A2"
verify a2 tok_20
check "F29 granted to the family" granted "$(jget status)"
check "F29 purchaser is the new adult" "$(uid bill.a2@test.local)" "$(row tok_20 purchaser_user_id)"

echo "Late completion and restore (launch expired)"
sql "update fhc_play_purchases set superseded=1 where family_id='$FAM_B'"  # start family B over
launch b1
REF_B2=$(jget launchRef)
sql "update fhc_billing_launches set expires_at = '2020-01-01 00:00:00' where ref = '$REF_B2'"
gsub tok_late PENDING "$FUTURE" 0 "$REF_B2"
verify b1 tok_late
check "F33 a PENDING purchase binds even after the launch expired" pending "$(jget status)"
check "F33 bound to family B" "$FAM_B" "$(row tok_late family_id)"
gsub tok_late ACTIVE "$FUTURE" 0 "$REF_B2"
rtdn m_late tok_late
check "F33 it completes later through a notification" done "$(jget status)"
req b1 GET /api/family/billing
check "F33 and the family is subscribed" true "$(jget entitled)"
check "F33 acknowledged once completed" 1 "$(row tok_late acknowledged)"
verify b1 tok_late
check "F34 restore after launch expiry keeps access" granted "$(jget status)"

echo "Notification before the app verifies (race)"
REF_A3=$(sql "select ref from fhc_billing_launches where family_id='$FAM_A' order by created_at desc limit 1")
gsub tok_race ACTIVE "$FUTURE" 0 "$REF_A3"
sql "update fhc_play_purchases set superseded=1 where family_id='$FAM_A'"
rtdn m_race tok_race
check "F35 the early notification waits unbound" unbound "$(jget status)"
verify a2 tok_race
check "F35 the app's verify binds it" granted "$(jget status)"
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY" >/dev/null
check "F35 reconciliation then completes the waiting notification" done "$(sql "select status from fhc_billing_rtdn_inbox where message_id='m_race'")"

echo "Durable notifications"
sql "insert into fhc_billing_rtdn_inbox (message_id, token_hash, purchase_token) values ('m_crash', sha2('tok_late',256), 'tok_late')"
gsub tok_late CANCELED "$LATER" 1 "$REF_B2"
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY" >/dev/null
check "F36 a stored but unprocessed notification (crash) is retried" done "$(sql "select status from fhc_billing_rtdn_inbox where message_id='m_crash'")"
check "F36 and its update applied" SUBSCRIPTION_STATE_CANCELED "$(row tok_late state)"
LOCK="fhc_play_$(printf %s tok_late | sha256sum | cut -c1-40)"
docker exec "$CONTAINER" mariadb -uroot -prootpw -e "SELECT GET_LOCK('$LOCK', 0), SLEEP(5)" >/dev/null &
HOLD=$!
sleep 1
gsub tok_late ACTIVE "$LATER" 1 "$REF_B2"
rtdn m_busy tok_late
check "F37 a notification for a token being checked is accepted" 200 "$STATUS"
check "F37 and left pending, not applied out of order" pending "$(jget status)"
check "F37 state unchanged meanwhile" SUBSCRIPTION_STATE_CANCELED "$(row tok_late state)"
verify b1 tok_late
check "F37 a verify for that token at the same time is told to retry" busy_retry "$(jget error)"
wait $HOLD
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY" >/dev/null
check "F37 after the lock clears, reconciliation applies the latest state" SUBSCRIPTION_STATE_ACTIVE "$(row tok_late state)"
rtdn m_busy tok_late
check "F37 the retried message is then a duplicate" duplicate "$(jget status)"

echo "Rate limits"
B1=$(uid bill.b1@test.local)
for _ in $(seq 1 30); do sql "insert into fhc_billing_attempts (user_id, kind, at) values ('$B1', 'verify', utc_timestamp())"; done
verify b1 tok_late
check "too many verify calls are slowed down" 429 "$STATUS"
for _ in $(seq 1 10); do sql "insert into fhc_billing_attempts (user_id, kind, at) values ('$B1', 'launch', utc_timestamp())"; done
sql "update fhc_play_purchases set superseded=1 where family_id='$FAM_B'"
launch b1
check "too many launches are slowed down" 429 "$STATUS"

echo "Leaks"
check "tokens are stored hashed as the key" 64 "$(sql "select length(token_hash) from fhc_play_purchases where token_hash=sha2('tok_20',256)")"
check "nothing in responses names Google's key" 0 "$(grep -c private_key <<<"$BODY")"

echo "F001 a non-granting linked replacement must not drop paid access"
req c1 POST /api/auth/signup '{"email":"bill.c1@test.local","password":"parentpass9","displayName":"Cas"}'
req c1 POST /api/family '{"name":"Billing C","displayName":"Cas"}'
FAM_C=$(jget family_id)
launch c1 premium_yearly yearly
REF_C=$(jget launchRef)
gsub tok_c_old ACTIVE "$FUTURE" 1 "$REF_C" premium_yearly yearly
verify c1 tok_c_old
check "F001 setup: family C has a granting yearly subscription" granted "$(jget status)"
req c1 POST /api/family/billing/play/launch '{"productId":"premium_monthly","basePlanId":"monthly","change":true}'
check "F001 a Play plan change gets its own launch" 200 "$STATUS"
REF_C=$(jget launchRef)
gsub tok_c_new PENDING "$FUTURE" 0 "$REF_C" premium_monthly monthly tok_c_old
verify c1 tok_c_new
check "F001 a PENDING linked replacement does not grant yet" pending "$(jget status)"
check "F001 the old paid token is NOT superseded" 0 "$(row tok_c_old superseded)"
req c1 GET /api/family/billing
check "F001 the family keeps its paid access" true "$(jget entitled)"
check "F001 access is still the old yearly plan" premium_yearly "$(jget grants.0.product_id)"
gsub tok_c_new ACTIVE "$LATER" 0 "$REF_C" premium_monthly monthly tok_c_old
verify c1 tok_c_new
check "F001 once the replacement activates, it grants" granted "$(jget status)"
check "F001 and only now is the old token superseded" 1 "$(row tok_c_old superseded)"
check "F001 one grant, the new monthly plan" premium_monthly "$(jget grants.0.product_id)"

echo "F002 the rate limit serializes check-and-reserve (no TOCTOU over-admission)"
req d1 POST /api/auth/signup '{"email":"bill.d1@test.local","password":"parentpass7","displayName":"Dee"}'
req d1 POST /api/family '{"name":"Billing D","displayName":"Dee"}'
D1=$(uid bill.d1@test.local)
# The per-(user,kind) reservation lock name fhc_billing_rate_ok() uses:
# 'fhcb:' + first 48 hex of sha256(user_id . "\0" . kind).
LOCK_D="fhcb:$(printf '%s\0%s' "$D1" launch | sha256sum | cut -c1-48)"
# Seed the rolling 10-minute 'launch' window to max-1 (launch max is 10): one slot left.
for _ in $(seq 1 9); do sql "insert into fhc_billing_attempts (user_id, kind, at) values ('$D1', 'launch', utc_timestamp())"; done
# Hold that reservation lock from another DB session, longer than the function's 5s
# acquire timeout, then launch: without the ability to serialize it must fail closed
# (deny) rather than guess, and must reserve nothing. (The dev server is single-
# threaded, so this models the contended reservation deterministically rather than
# via racing HTTP requests.)
docker exec "$CONTAINER" mariadb -uroot -prootpw -e "SELECT GET_LOCK('$LOCK_D', 0), SLEEP(7)" >/dev/null &
HOLD=$!
sleep 1
launch d1
check "F002 a launch that cannot serialize is denied, not admitted" 429 "$STATUS"
check "F002 and reserves nothing while denied" 9 "$(sql "select count(*) from fhc_billing_attempts where user_id='$D1' and kind='launch'")"
wait "$HOLD"
# With the lock free, exactly one launch fits the last slot and the next is over it.
launch d1
check "F002 the freed last slot admits exactly one launch" 200 "$STATUS"
launch d1
check "F002 the following launch is over the limit" 429 "$STATUS"
check "F002 the window never exceeded the launch max of 10" 10 "$(sql "select count(*) from fhc_billing_attempts where user_id='$D1' and kind='launch'")"

echo "F004 a bound 'pending' notification is not starved behind a large 'unbound' backlog"
req e1 POST /api/auth/signup '{"email":"bill.e1@test.local","password":"parentpass8","displayName":"Eve"}'
req e1 POST /api/family '{"name":"Billing E","displayName":"Eve"}'
launch e1
REF_E=$(jget launchRef)
gsub tok_fair ACTIVE "$FUTURE" 0 "$REF_E"
verify e1 tok_fair
check "F004 setup: family E has an active known token" granted "$(jget status)"
# A fresh notification for that known (bound) token, newest in the inbox.
sql "insert into fhc_billing_rtdn_inbox (message_id, token_hash, purchase_token, status, received_at)
     values ('m_fair_pending', sha2('tok_fair',256), 'tok_fair', 'pending', utc_timestamp())"
# A large backlog of OLDER unbound unknown-token rows (2 days old, still inside the
# 7-day unbound retry window) — exactly the backlog that starved the inbox before F004.
sql "insert into fhc_billing_rtdn_inbox (message_id, token_hash, purchase_token, status, received_at)
     select concat('m_bak_', seq), sha2(concat('unbound_', seq),256), concat('unbound_', seq), 'unbound',
            utc_timestamp() - interval 2 day
     from seq_1_to_250"
check "F004 setup: the 250 unbound + 1 pending rows we seeded are present" 251 "$(sql "select count(*) from fhc_billing_rtdn_inbox where message_id like 'm_bak_%' or message_id='m_fair_pending'")"
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY" >/dev/null
check "F004 the newer bound pending notification is processed despite the backlog" done "$(sql "select status from fhc_billing_rtdn_inbox where message_id='m_fair_pending'")"
# And unknown-token recovery is preserved: attempts-ordered rotation drains the
# backlog rather than starving it. 100 unbound rows are attempted per run, so after
# three runs all 250 seeded rows are attended to (attempts >= 1).
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY" >/dev/null
curl -s -o "$TMPBODY" -X POST "$BASE/api/billing/play/reconcile" -H "X-Reconcile-Key: $RECONCILE_KEY" >/dev/null
check "F004 over repeated runs every seeded unbound row is attended to (no starvation)" 0 "$(sql "select count(*) from fhc_billing_rtdn_inbox where message_id like 'm_bak_%' and attempts = 0")"
check "F004 unbound rows are retried, not dropped" 250 "$(sql "select count(*) from fhc_billing_rtdn_inbox where message_id like 'm_bak_%' and status = 'unbound'")"

echo "Closed catalog and exact offer binding"
req catalog1 POST /api/auth/signup '{"email":"bill.catalog1@test.local","password":"parentpass4","displayName":"Dee"}'
req catalog1 POST /api/family '{"name":"Catalog D","displayName":"Dee"}'
launch catalog1 family_hub_premium premium-monthly
check "catalog monthly base launch" 200 "$STATUS"
REF_D_BASE=$(jget launchRef)
gsub tok_d_wrongoffer PENDING "$FUTURE" 0 "$REF_D_BASE" family_hub_premium premium-monthly "" 1 premium-monthly-trial
verify catalog1 tok_d_wrongoffer
check "null launch cannot match a trial" launch_mismatch "$(jget error)"
check "mismatch creates no purchase" 0 "$(sql "select count(*) from fhc_play_purchases where token_hash=sha2('tok_d_wrongoffer',256)")"
gsub tok_d_base PENDING "$FUTURE" 0 "$REF_D_BASE" family_hub_premium premium-monthly
verify catalog1 tok_d_base
check "catalog base verifies without offer" pending "$(jget status)"
req catalog1 POST /api/family/billing/play/launch '{"productId":"family_hub_premium","basePlanId":"premium-monthly","offerId":"premium-monthly-trial"}'
check "catalog eligible trial launch" 200 "$STATUS"
REF_D_TRIAL=$(jget launchRef)
gsub tok_d_trialbase PENDING "$FUTURE" 0 "$REF_D_TRIAL" family_hub_premium premium-monthly
verify catalog1 tok_d_trialbase
check "trial launch cannot match base" launch_mismatch "$(jget error)"
gsub tok_d_trial PENDING "$FUTURE" 0 "$REF_D_TRIAL" family_hub_premium premium-monthly "" 1 premium-monthly-trial
verify catalog1 tok_d_trial
check "matching trial verifies" pending "$(jget status)"
req catalog1 POST /api/family/billing/play/launch '{"productId":"family_hub_premium","basePlanId":"premium-monthly","offerId":"unlisted-offer"}'
check "unlisted offer rejected at launch" product_not_allowed "$(jget error)"
gsub tok_d_unlisted PENDING "$FUTURE" 0 "$REF_D_BASE" family_hub_premium premium-monthly "" 1 unlisted-offer
verify catalog1 tok_d_unlisted
check "unlisted offer rejected at verify" product_not_allowed "$(jget error)"
req catalog1 POST /api/family/billing/play/launch '{"productId":"family_hub_premium","basePlanId":"premium-yearly","offerId":"premium-monthly-trial"}'
check "monthly trial cannot be used for yearly" product_not_allowed "$(jget error)"
launch catalog1 family_hub_premium premium-yearly
check "catalog yearly base launch" 200 "$STATUS"
REF_D_YEAR=$(jget launchRef)
gsub tok_d_year PENDING "$FUTURE" 0 "$REF_D_YEAR" family_hub_premium premium-yearly
verify catalog1 tok_d_year
check "yearly base verifies" pending "$(jget status)"
verify a2 tok_d_trial
check "catalog trial retains family binding" token_bound_elsewhere "$(jget error)"
gsub tok_d_two PENDING "$FUTURE" 0 "$REF_D_BASE" family_hub_premium premium-monthly "" 2
verify catalog1 tok_d_two
check "catalog retains cardinality guard" unexpected_product_cardinality "$(jget error)"
req catalog1 POST /api/family/billing/play/launch '{"productId":"family_hub_premium","basePlanId":"premium-monthly","offerId":false}'
check "non-string offer is rejected" product_not_allowed "$(jget error)"
gsub tok_d_trial ACTIVE "$FUTURE" 0 "$REF_D_TRIAL" family_hub_premium premium-monthly "" 1 premium-monthly-trial
verify catalog1 tok_d_trial
check "active allowed trial grants" granted "$(jget status)"
check "active allowed trial acknowledged after persist" 1 "$(acks tok_d_trial)"
finish
