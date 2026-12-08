#!/usr/bin/env bash
# Family Bank: a child asks for a loan, an adult approves or declines it, and the
# approved amount lands in the child's allowance balance. Each person sees only
# what they should. Needs every hosting-proof-family/sql file applied. Run through run.sh.
source "$(dirname "$0")/lib.sh"

echo "A family with a child, and a stranger"
req parent POST /api/auth/signup '{"email":"bankparent@test.local","password":"parentpass1","displayName":"Parent"}'
PARENT_ID=$(jget user.id)
req parent POST /api/family '{"name":"Bank Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.bank","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
req kid POST /api/auth/login '{"identifier":"kid.bank","password":"kidpass123"}'
check "child signs in" 200 "$STATUS"
req stranger POST /api/auth/signup '{"email":"bankstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Bank Family","displayName":"Stranger"}'

echo "Allowance money shows in the bank"
req parent POST /api/family/allowance/entry "{\"memberUserId\":\"$KID_ID\",\"entryType\":\"parent_deposit\",\"amountCents\":500,\"note\":\"Weekly\"}"
check "parent deposits" 201 "$STATUS"
req kid GET /api/family/bank
check "child reads the bank" 200 "$STATUS"
check "child's balance is the allowance" 500 "$(jget balances.0.balance_cents)"
check "deposit shows as a deposit" deposit "$(jget entries.0.kind)"

echo "Loan requests"
req kid POST /api/family/bank/loans '{"amountCents":0,"purpose":"Nothing"}'
check "zero amount refused" 400 "$STATUS"
req kid POST /api/family/bank/loans '{"amountCents":1200,"purpose":"  "}'
check "empty purpose refused" 400 "$STATUS"
req kid POST /api/family/bank/loans '{"amountCents":1200,"purpose":"Lemonade stand"}'
check "child asks for a loan" 201 "$STATUS"
LOAN1=$(jget id)
req kid POST /api/family/bank/loans '{"amountCents":300,"purpose":"Comic"}'
LOAN2=$(jget id)
req kid POST /api/family/bank/loans '{"amountCents":100,"purpose":"Sticker"}'
LOAN3=$(jget id)

req kid POST "/api/family/bank/loans/$LOAN1/decide" '{"approve":true}'
check "a child cannot approve" 403 "$STATUS"
req stranger POST "/api/family/bank/loans/$LOAN1/decide" '{"approve":true}'
check "another family's adult cannot see it" 404 "$STATUS"
req stranger GET /api/family/bank
check "another family's bank is empty" "[]" "$(jget loans)"

req parent GET /api/family/bank
check "parent sees 3 pending loans" 3 "$(php -r 'echo count(array_filter(json_decode($argv[1],true)["loans"],fn($l)=>$l["status"]==="pending"));' "$BODY")"

req parent POST "/api/family/bank/loans/$LOAN1/decide" '{"approve":true}'
check "parent approves" 200 "$STATUS"
check "status approved" approved "$(jget status)"
req parent POST "/api/family/bank/loans/$LOAN1/decide" '{"approve":true}'
check "cannot approve twice" 409 "$STATUS"
check "one disbursement only" 1 "$(sql "select count(*) from fhc_allowance_ledger where loan_id='$LOAN1'")"

req parent POST "/api/family/bank/loans/$LOAN2/decide" '{"approve":false}'
check "parent declines" declined "$(jget status)"

req parent POST "/api/family/bank/loans/$LOAN3/withdraw" '{}'
check "only the borrower can withdraw" 404 "$STATUS"
req kid POST "/api/family/bank/loans/$LOAN3/withdraw" '{}'
check "borrower withdraws" withdrawn "$(jget status)"

req kid GET /api/family/bank
check "balance includes the approved loan" 1700 "$(jget balances.0.balance_cents)"
check "loan shows as a disbursement" 1 "$(php -r 'echo count(array_filter(json_decode($argv[1],true)["entries"],fn($e)=>$e["kind"]==="loan_disbursement"));' "$BODY")"

echo "Savings goal"
req kid POST /api/family/bank/goal '{"title":"Bike","targetCents":5000}'
check "child sets a goal" 200 "$STATUS"
req kid POST /api/family/bank/goal '{"title":"Better bike","targetCents":8000}'
check "goal replaced, not duplicated" 1 "$(sql "select count(*) from fhc_savings_goals where member_user_id='$KID_ID'")"
req kid GET /api/family/bank
check "child reads the goal" 8000 "$(jget goals.0.target_cents)"

echo "A child sees only their own money"
req parent POST /api/family/allowance/entry "{\"memberUserId\":\"$PARENT_ID\",\"entryType\":\"parent_deposit\",\"amountCents\":900,\"note\":\"Self\"}"
req kid GET /api/family/bank
check "child sees one balance" 1 "$(php -r 'echo count(json_decode($argv[1],true)["balances"]);' "$BODY")"
req parent GET /api/family/bank
check "parent sees both balances" 2 "$(php -r 'echo count(json_decode($argv[1],true)["balances"]);' "$BODY")"

finish
