#!/usr/bin/env bash
# Accountability: a question opens with participants; each gives an account and
# sees only their own until everyone is heard; then all participants see every
# account and the question can close with common ground. Run through run.sh.
source "$(dirname "$0")/lib.sh"

echo "A family of three, and a stranger"
req parent POST /api/auth/signup '{"email":"acctparent@test.local","password":"parentpass1","displayName":"Parent"}'
PARENT_ID=$(jget user.id)
req parent POST /api/family '{"name":"Acct Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.acct","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
req kid POST /api/auth/login '{"identifier":"kid.acct","password":"kidpass123"}'
req parent POST /api/family/children/login '{"displayName":"Sib","username":"sib.acct","password":"sibpass123","confirmed13":true}'
req sib POST /api/auth/login '{"identifier":"sib.acct","password":"sibpass123"}'
check "children sign in" 200 "$STATUS"
req stranger POST /api/auth/signup '{"email":"acctstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
STRANGER_ID=$(jget user.id)
req stranger POST /api/family '{"name":"Other Acct Family","displayName":"Stranger"}'

echo "Opening a question"
req parent POST /api/family/accountability '{"door":"verdict","topic":"x","participantIds":[]}'
check "unknown door refused" 400 "$STATUS"
req parent POST /api/family/accountability '{"door":"accountability","topic":"  ","participantIds":[]}'
check "empty topic refused" 400 "$STATUS"
req parent POST /api/family/accountability "{\"door\":\"accountability\",\"topic\":\"Screen time\",\"participantIds\":[\"$STRANGER_ID\"]}"
check "outsider cannot be a participant" 400 "$STATUS"
req parent POST /api/family/accountability "{\"door\":\"accountability\",\"topic\":\"Screen time\",\"participantIds\":[\"$KID_ID\"]}"
check "parent opens a question with the child" 201 "$STATUS"
S=$(jget id)
check "opener is a participant" 2 "$(sql "select count(*) from fhc_session_participants where session_id='$S'")"

echo "Accounts before conclusion"
req sib POST "/api/family/accountability/$S/account" '{"body":"I was not there"}'
check "a non-participant cannot give an account" 403 "$STATUS"
req stranger POST "/api/family/accountability/$S/account" '{"body":"hi"}'
check "another family cannot see the question" 404 "$STATUS"
req parent POST "/api/family/accountability/$S/close" '{"commonGround":"x"}'
check "cannot close before everyone is heard" 409 "$STATUS"
req parent POST "/api/family/accountability/$S/account" '{"body":"Parent account"}'
check "parent gives an account" 200 "$STATUS"
req parent POST "/api/family/accountability/$S/account" '{"body":"Parent account, revised"}'
check "account can be revised while others wait" 200 "$STATUS"
req kid GET /api/family/accountability
check "child does not see the parent's account yet" "[]" "$(jget sessions.0.accounts)"
req sib GET /api/family/accountability
check "family sees the question is open" open "$(jget sessions.0.status)"
check "and who is in it" 2 "$(php -r 'echo count(json_decode($argv[1],true)["sessions"][0]["participant_ids"]);' "$BODY")"
req kid POST "/api/family/accountability/$S/account" '{"body":"Kid account"}'
check "child gives an account" 200 "$STATUS"

req kid GET /api/family/accountability
check "everyone heard" true "$(jget sessions.0.everyone_heard)"
check "child now sees both accounts" 2 "$(php -r 'echo count(json_decode($argv[1],true)["sessions"][0]["accounts"]);' "$BODY")"
check "revised account shown" "Parent account, revised" "$(php -r 'foreach(json_decode($argv[1],true)["sessions"][0]["accounts"] as $a) if($a["user_id"]===$argv[2]) echo $a["body"];' "$BODY" "$PARENT_ID")"
req sib GET /api/family/accountability
check "a non-participant still sees no accounts" "[]" "$(jget sessions.0.accounts)"
req kid POST "/api/family/accountability/$S/account" '{"body":"changed"}'
check "accounts fixed once everyone is heard" 409 "$STATUS"

echo "Closing"
req kid POST "/api/family/accountability/$S/close" '{"commonGround":"Phones off at 8"}'
check "a participant closes" 200 "$STATUS"
req parent POST "/api/family/accountability/$S/close" '{"commonGround":"again"}'
check "cannot close twice" 409 "$STATUS"
req parent GET /api/family/accountability
check "common ground recorded" "Phones off at 8" "$(jget sessions.0.common_ground)"

finish
