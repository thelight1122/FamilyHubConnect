#!/usr/bin/env bash
# Google Play subscriptions against a fake Google (fake_google.php), following the
# shared fixtures PLAY-BILLING-FIXTURES-v0.1 (F-numbers below). The family owns the
# subscription; the server checks every purchase with Google before granting it.
source "$(dirname "$0")/lib.sh"
G="$FAKE_GOOGLE_DIR"
FUTURE=2031-01-01T00:00:00Z; LATER=2032-06-01T00:00:00Z; PAST=2020-01-01T00:00:00Z
uid() { sql "select id from fhc_users where email='$1' or username='$1'"; }
# gsub TOKEN STATE EXPIRY ACK(0|1) LAUNCHREF [PRODUCT] [BASEPLAN] [LINKED] [ITEMS]
gsub() {
  php -r '[$_, $dir, $tok, $state, $exp, $ack, $ref, $prod, $base, $linked, $items] = $argv;
    $li = ["productId" => $prod, "expiryTime" => $exp, "offerDetails" => ["basePlanId" => $base]];
    $s = ["subscriptionState" => "SUBSCRIPTION_STATE_$state",
      "acknowledgementState" => $ack === "1" ? "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" : "ACKNOWLEDGEMENT_STATE_PENDING",
      "externalAccountIdentifiers" => ["obfuscatedExternalAccountId" => $ref], "lineItems" => array_fill(0, (int)$items, $li)];
    if ($linked !== "") $s["linkedPurchaseToken"] = $linked;
    file_put_contents("$dir/sub_" . hash("sha256", $tok) . ".json", json_encode($s));' \
    "$G" "$1" "$2" "$3" "$4" "$5" "${6:-premium_monthly}" "${7:-monthly}" "${8:-}" "${9:-1}"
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
check "a token Google doesn't know is refused" purchase_not_found "$(jget error)"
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
check "F15 a push for an unknown token is ignored" ignored "$(jget status)"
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

echo "Leaks"
check "tokens are stored hashed as the key" 64 "$(sql "select length(token_hash) from fhc_play_purchases where token_hash=sha2('tok_20',256)")"
check "nothing in responses names Google's key" 0 "$(grep -c private_key <<<"$BODY")"
finish
