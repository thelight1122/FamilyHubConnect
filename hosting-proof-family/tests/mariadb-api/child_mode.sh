#!/usr/bin/env bash
# Child mode: an adult hands the phone to an under-13 (managed) child. The
# session then works as that child until the adult's password ends it.
source "$(dirname "$0")/lib.sh"

echo "A family: parent, a managed child, a 13+ child, and a stranger"
req parent POST /api/auth/signup '{"email":"cmparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Mode Family","displayName":"Parent"}'
req parent POST /api/family/children '{"displayName":"Little"}'
LITTLE=$(jget id)
req parent POST /api/family/children/login '{"displayName":"Teen","username":"teen.mode","password":"teenpass12","confirmed13":true}'
req teen POST /api/auth/login '{"identifier":"teen.mode","password":"teenpass12"}'
TEEN=$(sql "select id from fhc_users where username='teen.mode'")
req stranger POST /api/auth/signup '{"email":"cmstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Mode Family","displayName":"Stranger"}'
req stranger POST /api/family/children '{"displayName":"Theirs"}'
THEIRS=$(jget id)

echo "Starting"
req teen POST /api/family/child-mode/start "{\"childId\":\"$LITTLE\"}"
check "a child cannot start Child mode" 403 "$STATUS"
req parent POST /api/family/child-mode/start "{\"childId\":\"$TEEN\"}"
check "not for a child with their own login" 404 "$STATUS"
req parent POST /api/family/child-mode/start "{\"childId\":\"$THEIRS\"}"
check "not for another family's child" 404 "$STATUS"
req parent POST /api/family/child-mode/start "{\"childId\":\"$LITTLE\"}"
check "an adult starts Child mode" 200 "$STATUS"
check "it names the child" Little "$(jget child.name)"

echo "Working as the child"
req parent GET /api/auth/me
check "the app now sees the child" "$LITTLE" "$(jget user.id)"
check "as a child" child "$(jget user.family_role)"
check "with the child's name" Little "$(jget user.display_name)"
check "and knows whose phone it is" Parent "$(jget user.child_mode.adult_name)"
check "no email is shown" "" "$(jget user.email)"
req parent GET /api/family/core
check "the family sees a child membership" child "$(jget membership.role)"
req parent POST /api/family/children '{"displayName":"Sneaky"}'
check "adult actions are refused" 403 "$STATUS"
req parent POST /api/family/desk/assignments '{"title":"Colouring page"}'
check "the child adds to their own desk" 201 "$STATUS"
check "it is the child's assignment" "$LITTLE" "$(sql "select child_id from fhc_desk_assignments where title='Colouring page'")"
req parent GET "/api/family/desk?child=$TEEN"
check "the child cannot open a sibling's desk" 404 "$STATUS"
req parent POST /api/family/child-mode/start "{\"childId\":\"$LITTLE\"}"
check "it cannot be started twice" 409 "$STATUS"
req parent POST /api/auth/logout
check "signing out needs the adult first" 403 "$STATUS"
req parent POST /api/auth/role '{"family_role":"adult"}'
check "the role cannot be changed" 403 "$STATUS"

echo "Leaving"
req parent POST /api/family/child-mode/exit '{"password":"wrongpass1"}'
check "a wrong password keeps Child mode" 403 "$STATUS"
req parent POST /api/family/child-mode/exit '{"password":""}'
check "an empty password keeps Child mode" 403 "$STATUS"
req parent GET /api/auth/me
check "still the child" "$LITTLE" "$(jget user.id)"
req parent POST /api/family/child-mode/exit '{"password":"parentpass1"}'
check "the adult's password ends it" 200 "$STATUS"
req parent GET /api/auth/me
check "the adult is back" adult "$(jget user.family_role)"
check "Child mode is off" "" "$(jget user.child_mode)"
req parent POST /api/family/child-mode/exit '{"password":"parentpass1"}'
check "ending it twice is refused" 409 "$STATUS"

echo "Safety"
req parent POST /api/family/child-mode/start "{\"childId\":\"$LITTLE\"}"
sql "update fhc_family_members set managed = 0 where user_id='$LITTLE'"
req parent GET /api/auth/me
check "if the child stops being managed, it ends" adult "$(jget user.family_role)"
check "and the session is cleared" "NULL" "$(sql "select ifnull(max(acting_child_id),'NULL') from fhc_sessions")"

finish
