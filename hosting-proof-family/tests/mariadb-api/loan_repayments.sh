#!/usr/bin/env bash
# Family Bank loan repayments: paid from the borrower's wallet, never more than
# is owed or than the wallet holds; a loan paid in full is marked repaid.
source "$(dirname "$0")/lib.sh"

echo "A family, a child with a \$10 loan, and a stranger"
req parent POST /api/auth/signup '{"email":"repayparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Repay Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.repay","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
req kid POST /api/auth/login '{"identifier":"kid.repay","password":"kidpass123"}'
req parent POST /api/family/children/login '{"displayName":"Sib","username":"sib.repay","password":"sibpass123","confirmed13":true}'
req sib POST /api/auth/login '{"identifier":"sib.repay","password":"sibpass123"}'
req stranger POST /api/auth/signup '{"email":"repaystranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Repay Family","displayName":"Stranger"}'
req kid POST /api/family/bank/loans '{"amountCents":1000,"purpose":"Bike lock"}'
LOAN=$(jget id)
req kid POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":100}'
check "a pending loan cannot be repaid" 409 "$STATUS"
req parent POST "/api/family/bank/loans/$LOAN/decide" '{"approve":true}'
check "loan approved" 200 "$STATUS"
bal() { sql "select coalesce(sum(amount_cents),0) from fhc_allowance_ledger where member_user_id='$KID_ID'"; }
check "wallet holds the \$10 loan" 1000 "$(bal)"

echo "Who can repay"
req sib POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":100}'
check "another child cannot repay it" 404 "$STATUS"
req stranger POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":100}'
check "another family cannot see it" 404 "$STATUS"

echo "Limits"
req kid POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":0}'
check "zero refused" 400 "$STATUS"
req kid POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":1500}'
check "more than owed refused" 400 "$STATUS"
req parent POST /api/family/allowance/entry "{\"memberUserId\":\"$KID_ID\",\"entryType\":\"payout\",\"amountCents\":800,\"note\":\"Spent\"}"
req kid POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":300}'
check "more than the wallet holds refused" 400 "$STATUS"

echo "Repaying"
req kid POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":200}'
check "child repays \$2" 200 "$STATUS"
check "still owed \$8" 800 "$(jget owed_cents)"
check "wallet down to \$0" 0 "$(bal)"
req kid GET /api/family/bank
check "loan shows \$2 repaid" 200 "$(jget loans.0.repaid_cents)"
check "loan still active" approved "$(jget loans.0.status)"
check "repayment in the history" 1 "$(php -r 'echo count(array_filter(json_decode($argv[1],true)["entries"],fn($e)=>$e["kind"]==="loan_repayment"));' "$BODY")"
req parent POST /api/family/allowance/entry "{\"memberUserId\":\"$KID_ID\",\"entryType\":\"parent_deposit\",\"amountCents\":800,\"note\":\"Chores\"}"
req parent POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":800}'
check "a parent records the rest" 200 "$STATUS"
req kid GET /api/family/bank
check "loan marked repaid" repaid "$(jget loans.0.status)"
check "repaid in full" 1000 "$(jget loans.0.repaid_cents)"
req kid POST "/api/family/bank/loans/$LOAN/repay" '{"amountCents":1}'
check "a repaid loan takes no more" 409 "$STATUS"

finish
