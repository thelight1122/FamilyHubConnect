#!/usr/bin/env bash
# Children 13+ created directly by an adult (own login, no invite), and the rule
# that accepting an invite never rewrites an existing membership.
# Needs every hosting-proof-family/sql file applied. Run through run.sh.
source "$(dirname "$0")/lib.sh"

echo "Parent sets up a family"
req parent POST /api/auth/signup '{"email":"parent2@test.local","password":"parentpass1","displayName":"Parent"}'
check "parent signs up" 201 "$STATUS"
PARENT_ID=$(jget user.id)
req parent POST /api/family '{"name":"Login Family","displayName":"Parent"}'
check "parent creates family" 201 "$STATUS"
FAMILY_ID=$(jget family_id)

echo "Guards on direct child logins"
req parent POST /api/family/children/login '{"displayName":"Cindy","username":"cindy","password":"cindypass1"}'
check "13+ confirmation required" 400 "$STATUS"
req parent POST /api/family/children/login '{"displayName":"Cindy","password":"cindypass1","confirmed13":true}'
check "username required" 400 "$STATUS"
for bad in "ab" "has space" "-dash.first" "last." "a@b" "UPPER_ok_but_toolong_______________"; do
  req parent POST /api/family/children/login "{\"displayName\":\"Cindy\",\"username\":\"$bad\",\"password\":\"cindypass1\",\"confirmed13\":true}"
  check "bad username '$bad' refused" 400 "$STATUS"
done
req parent POST /api/family/children/login '{"displayName":"Cindy","username":"cindy","email":"not-an-email","password":"cindypass1","confirmed13":true}'
check "invalid email refused" 400 "$STATUS"
req parent POST /api/family/children/login '{"displayName":"Cindy","username":"cindy","password":"short","confirmed13":true}'
check "short password refused" 400 "$STATUS"
req parent POST /api/family/children/login '{"displayName":"","username":"cindy","password":"cindypass1","confirmed13":true}'
check "empty name refused" 400 "$STATUS"
req parent POST /api/family/children/login '{"displayName":"Cindy","username":"cindy","email":"parent2@test.local","password":"cindypass1","confirmed13":true}'
check "email already in use refused" 409 "$STATUS"

echo "Parent creates a child 13+ directly"
req parent POST /api/family/children/login '{"displayName":"Cindy","username":"Cindy.P","email":"Cindy@Test.local","password":"cindypass1","confirmed13":true}'
check "child account created" 201 "$STATUS"
CINDY_ID=$(jget id)
check "username stored in lower case" "cindy.p" "$(jget username)"
check "email stored in lower case" "cindy@test.local" "$(jget email)"
check "membership: child, active, own login, age confirmed by parent" "child active 0 1 $PARENT_ID"   "$(sql "select role, status, managed, age_confirmed_13_plus, age_confirmed_by_user_id from fhc_family_members where user_id='$CINDY_ID' and family_id='$FAMILY_ID'" | tr '	' ' ')"
check "no invite was created" 0 "$(sql "select count(*) from fhc_family_invites where family_id='$FAMILY_ID'")"
req parent POST /api/family/children/login '{"displayName":"Other","username":"CINDY.P","password":"otherpass1","confirmed13":true}'
check "username taken (any case) refused" 409 "$STATUS"
req parent POST /api/family/children/login '{"displayName":"Ben","username":"ben_13","password":"benpass123","confirmed13":true}'
check "child without email created" 201 "$STATUS"
BEN_ID=$(jget id)
check "no email stored" NULL "$(sql "select ifnull(email,'NULL') from fhc_users where id='$BEN_ID'")"
req parent GET /api/family/core
check "core lists the child" "Cindy" "$(member "$CINDY_ID" display_name)"
check "child is not managed" false "$(member "$CINDY_ID" managed)"
check "no age check pending" false "$(member "$CINDY_ID" needs_age_check)"
check "parent sees the child's username" "cindy.p" "$(member "$CINDY_ID" username)"
check "parent is still the adult" adult "$(member "$PARENT_ID" role)"

echo "The child signs in"
req cindy POST /api/auth/login '{"email":"cindy@test.local","password":"cindypass1"}'
check "child signs in with email" 200 "$STATUS"
req ben POST /api/auth/login '{"identifier":"Ben_13","password":"benpass123"}'
check "child without email signs in with username (any case)" 200 "$STATUS"
check "payload carries the username" "ben_13" "$(jget user.username)"
req ben GET /api/family/core
check "a child does not see others' usernames" "" "$(member "$CINDY_ID" username)"
req nobody POST /api/auth/login '{"identifier":"ben_13","password":"wrongpass1"}'
check "wrong password refused" 401 "$STATUS"
req cindy GET /api/family/core
check "child sees the family" "Login Family" "$(jget family.name)"
check "child is a child there" child "$(jget membership.role)"
req cindy POST /api/family/children/login '{"displayName":"Sneaky","username":"sneaky","password":"sneakypass","confirmed13":true}'
check "a child cannot create a child login" 403 "$STATUS"

echo "Accepting an invite never rewrites a membership"
req parent POST /api/family/invites '{"role":"child","displayName":"Dana","childIs13Plus":true}'
DANA_CODE=$(jget code)
req parent POST /api/family/invites/accept "{\"code\":\"$DANA_CODE\"}"
check "parent opening a child invite is refused" 409 "$STATUS"
check "the reason is given" already_in_family "$(jget error)"
check "parent membership unchanged (creator is owner)" "owner Parent" \
  "$(sql "select role, display_name from fhc_family_members where user_id='$PARENT_ID' and family_id='$FAMILY_ID'" | tr '\t' ' ')"
check "invite still unused" "NULL" "$(sql "select ifnull(used_at,'NULL') from fhc_family_invites where display_name='Dana'")"
req cindy POST /api/family/invites/accept "{\"code\":\"$DANA_CODE\"}"
check "another member opening it is refused too" 409 "$STATUS"
check "child membership unchanged" "child Cindy" \
  "$(sql "select role, display_name from fhc_family_members where user_id='$CINDY_ID' and family_id='$FAMILY_ID'" | tr '\t' ' ')"
req dana POST /api/auth/signup '{"email":"dana@test.local","password":"danapass12","displayName":"Dana"}'
req dana POST /api/family/invites/accept "{\"code\":\"$DANA_CODE\"}"
check "the person it is for can still accept it" 200 "$STATUS"

finish
