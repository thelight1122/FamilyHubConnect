#!/usr/bin/env bash
# Family roles come from the family, and Family Announcements: adults post,
# everyone sees them until an adult clears them, children confirm each one.
source "$(dirname "$0")/lib.sh"

echo "A family: a parent, two children with logins, and a stranger"
req parent POST /api/auth/signup '{"email":"annparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Ann Family","displayName":"Parent"}'
PARENT_ID=$(sql "select id from fhc_users where email='annparent@test.local'")
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.ann","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
req kid POST /api/auth/login '{"identifier":"kid.ann","password":"kidpass123"}'
req parent POST /api/family/children/login '{"displayName":"Teen","username":"teen.ann","password":"teenpass123","confirmed13":true}'
TEEN_ID=$(jget id)
req teen POST /api/auth/login '{"identifier":"teen.ann","password":"teenpass123"}'
req stranger POST /api/auth/signup '{"email":"annstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Ann Family","displayName":"Stranger"}'

echo "Roles come from the family"
sql "update fhc_users set family_role='child' where id='$PARENT_ID'"
req parent GET /api/auth/me
check "a mislabelled adult account still shows adult" adult "$(jget user.family_role)"
req kid POST /api/auth/role '{"family_role":"adult"}'
check "a child cannot make themselves adult" child "$(jget user.family_role)"
req kid GET /api/auth/me
check "still a child after trying" child "$(jget user.family_role)"

echo "An adult changes a member's role"
req kid POST "/api/family/members/$TEEN_ID/role" '{"role":"adult"}'
check "a child cannot change roles" 403 "$STATUS"
req parent POST "/api/family/members/$PARENT_ID/role" '{"role":"child","confirmed13":true}'
check "nobody changes their own role" 400 "$STATUS"
req parent POST "/api/family/members/$TEEN_ID/role" '{"role":"adult"}'
check "teen made an adult" 200 "$STATUS"
req teen GET /api/auth/me
check "teen now shows adult" adult "$(jget user.family_role)"
req teen POST "/api/family/members/$PARENT_ID/role" '{"role":"child","confirmed13":true}'
check "the family's creator stays an adult" 400 "$STATUS"
req parent POST "/api/family/members/$TEEN_ID/role" '{"role":"child"}'
check "back to child needs the 13+ confirmation" 400 "$STATUS"
req parent POST "/api/family/members/$TEEN_ID/role" '{"role":"child","confirmed13":true}'
check "teen made a child again" 200 "$STATUS"
req teen GET /api/auth/me
check "teen can still sign in as a child" child "$(jget user.family_role)"
req stranger POST "/api/family/members/$KID_ID/role" '{"role":"adult"}'
check "another family cannot touch roles" 404 "$STATUS"

echo "Posting"
req kid POST /api/family/announcements '{"body":"Pizza night!"}'
check "a child cannot post" 403 "$STATUS"
req parent POST /api/family/announcements '{"body":"   "}'
check "an empty announcement is refused" 400 "$STATUS"
req parent POST /api/family/announcements '{"body":"Dentist at 4pm today"}'
check "an adult posts" 200 "$STATUS"
ANN=$(jget id)

echo "Seeing and confirming"
req kid GET /api/family/announcements
check "the child sees it" "Dentist at 4pm today" "$(jget announcements.0.body)"
check "not yet confirmed" false "$(jget announcements.0.acked_by_me)"
check "children do not see who confirmed" "" "$(jget announcements.0.children)"
req stranger GET /api/family/announcements
check "another family sees nothing" "[]" "$(jget announcements)"
req stranger POST "/api/family/announcements/$ANN/ack" ''
check "another family cannot confirm it" 404 "$STATUS"
req kid POST "/api/family/announcements/$ANN/ack" ''
check "the child confirms" 200 "$STATUS"
req kid POST "/api/family/announcements/$ANN/ack" ''
check "confirming twice is harmless" 200 "$STATUS"
req kid GET /api/family/announcements
check "now confirmed" true "$(jget announcements.0.acked_by_me)"
check "still showing until cleared" 1 "$(php -r 'echo count(json_decode($argv[1],true)["announcements"]);' "$BODY")"
req parent GET /api/family/announcements
check "the adult sees which children confirmed" 1 "$(php -r 'echo count(array_filter(json_decode($argv[1],true)["announcements"][0]["children"],fn($c)=>$c["acked_at"]!==null));' "$BODY")"

echo "Clearing"
req kid POST "/api/family/announcements/$ANN/clear" ''
check "a child cannot clear it" 403 "$STATUS"
req parent POST "/api/family/announcements/$ANN/clear" ''
check "an adult clears it" 200 "$STATUS"
req kid GET /api/family/announcements
check "gone for everyone" "[]" "$(jget announcements)"
req parent POST "/api/family/announcements/$ANN/clear" ''
check "a cleared announcement is not found again" 404 "$STATUS"

finish
