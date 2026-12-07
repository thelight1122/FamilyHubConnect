#!/usr/bin/env bash
# The child page on the Family screen: an adult renames a child, gives a managed
# child (no login) who has turned 13 a login, and resets a child's password.
# Needs every hosting-proof-family/sql file applied. Run through run.sh.
source "$(dirname "$0")/lib.sh"

echo "Two families"
req parent POST /api/auth/signup '{"email":"parent3@test.local","password":"parentpass1","displayName":"Parent"}'
PARENT_ID=$(jget user.id)
req parent POST /api/family '{"name":"Page Family","displayName":"Parent"}'
FAMILY_ID=$(jget family_id)
req stranger POST /api/auth/signup '{"email":"stranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Family","displayName":"Stranger"}'
check "both families created" 201 "$STATUS"

req parent POST /api/family/children '{"displayName":"Timmy"}'
TIMMY_ID=$(jget id)
req parent POST /api/family/children/login '{"displayName":"Teen","username":"teen.page","password":"teenpass12","confirmed13":true}'
TEEN_ID=$(jget id)
req teen POST /api/auth/login '{"identifier":"teen.page","password":"teenpass12"}'
check "teen signs in" 200 "$STATUS"

echo "Rename"
req parent POST "/api/family/members/$TIMMY_ID/profile" '{"displayName":"Tim"}'
check "parent renames a managed child" 200 "$STATUS"
check "membership and account renamed" "Tim Tim" \
  "$(sql "select m.display_name, u.display_name from fhc_family_members m join fhc_users u on u.id=m.user_id where m.user_id='$TIMMY_ID'" | tr '\t' ' ')"
req parent POST "/api/family/members/$TEEN_ID/profile" '{"displayName":"Teena"}'
check "parent renames a child with a login" 200 "$STATUS"
req parent POST "/api/family/members/$TIMMY_ID/profile" '{"displayName":"  "}'
check "empty name refused" 400 "$STATUS"
req parent POST "/api/family/members/$PARENT_ID/profile" '{"displayName":"Boss"}'
check "an adult cannot be renamed this way" 404 "$STATUS"
req teen POST "/api/family/members/$TIMMY_ID/profile" '{"displayName":"Sneaky"}'
check "a child cannot rename" 403 "$STATUS"
req stranger POST "/api/family/members/$TIMMY_ID/profile" '{"displayName":"Sneaky"}'
check "another family's adult cannot rename" 404 "$STATUS"

echo "A managed child who turned 13 gets a login"
req parent POST "/api/family/members/$TIMMY_ID/login" '{"username":"tim","password":"timpass123"}'
check "13+ confirmation required" 400 "$STATUS"
req parent POST "/api/family/members/$TIMMY_ID/login" '{"username":"teen.page","password":"timpass123","confirmed13":true}'
check "taken username refused" 409 "$STATUS"
req parent POST "/api/family/members/$TIMMY_ID/login" '{"username":"x","password":"timpass123","confirmed13":true}'
check "bad username refused" 400 "$STATUS"
req parent POST "/api/family/members/$TEEN_ID/login" '{"username":"again","password":"againpass1","confirmed13":true}'
check "a child who already has a login is refused" 404 "$STATUS"
req teen POST "/api/family/members/$TIMMY_ID/login" '{"username":"tim","password":"timpass123","confirmed13":true}'
check "a child cannot set up a login" 403 "$STATUS"
req stranger POST "/api/family/members/$TIMMY_ID/login" '{"username":"tim","password":"timpass123","confirmed13":true}'
check "another family's adult cannot set up a login" 404 "$STATUS"
check "still managed after refusals" 1 "$(sql "select managed from fhc_family_members where user_id='$TIMMY_ID'")"
req parent POST "/api/family/members/$TIMMY_ID/login" '{"username":"Tim","password":"timpass123","confirmed13":true}'
check "parent sets up the login" 200 "$STATUS"
check "now own login, age confirmed by parent" "0 1 $PARENT_ID" \
  "$(sql "select managed, age_confirmed_13_plus, age_confirmed_by_user_id from fhc_family_members where user_id='$TIMMY_ID'" | tr '\t' ' ')"
req tim POST /api/auth/login '{"identifier":"tim","password":"timpass123"}'
check "Tim signs in with the username" 200 "$STATUS"
req tim GET /api/family/core
check "Tim sees the family as a child" "Page Family child" "$(jget family.name) $(jget membership.role)"

echo "Password reset"
req parent POST "/api/family/members/$TEEN_ID/password" '{"password":"short"}'
check "short password refused" 400 "$STATUS"
req teen POST "/api/family/members/$TEEN_ID/password" '{"password":"mynewpass1"}'
check "a child cannot reset a password" 403 "$STATUS"
req stranger POST "/api/family/members/$TEEN_ID/password" '{"password":"hackedpw12"}'
check "another family's adult cannot reset it" 404 "$STATUS"
req parent POST "/api/family/members/$TEEN_ID/password" '{"password":"newteenpass"}'
check "parent resets the password" 200 "$STATUS"
check "the child's sessions are ended" 0 "$(sql "select count(*) from fhc_sessions where user_id='$TEEN_ID'")"
req teen GET /api/family/core
check "old session no longer works" 401 "$STATUS"
TOK[teen2]=""; req teen2 POST /api/auth/login '{"identifier":"teen.page","password":"teenpass12"}'
check "old password refused" 401 "$STATUS"
req teen2 POST /api/auth/login '{"identifier":"teen.page","password":"newteenpass"}'
check "new password works" 200 "$STATUS"
req parent POST "/api/family/members/$PARENT_ID/password" '{"password":"takeover12"}'
check "an adult's password cannot be reset this way" 404 "$STATUS"

echo "Saying a child is under 13 removes the username"
req parent POST "/api/family/members/$TIMMY_ID/age" '{"decision":"under_13"}'
check "parent records under 13" 200 "$STATUS"
check "email, username and password cleared" "NULL NULL NULL" \
  "$(sql "select ifnull(email,'NULL'), ifnull(username,'NULL'), ifnull(password_hash,'NULL') from fhc_users where id='$TIMMY_ID'" | tr '\t' ' ')"
req tim2 POST /api/auth/login '{"identifier":"tim","password":"timpass123"}'
check "Tim can no longer sign in" 401 "$STATUS"

finish
