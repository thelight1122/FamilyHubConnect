#!/usr/bin/env bash
# Managed child profiles (under 13, no login): add, use across modules, remove.
# Needs every hosting-proof-family/sql file applied. Run through run.sh.
source "$(dirname "$0")/lib.sh"

echo "Parent sets up a family"
req parent POST /api/auth/signup '{"email":"parent@test.local","password":"parentpass1","displayName":"Parent"}'
check "parent signs up" 201 "$STATUS"
PARENT_ID=$(jget user.id)
req parent POST /api/family '{"name":"Test Family","displayName":"Parent"}'
check "parent creates family" 201 "$STATUS"
FAMILY_ID=$(jget family_id)

echo "13+ rule on child invites"
req parent POST /api/family/invites '{"role":"child","displayName":"Little"}'
check "child invite without 13+ confirmation refused" 400 "$STATUS"
req parent POST /api/family/invites '{"role":"child","displayName":"Teen","childIs13Plus":true}'
check "child invite with 13+ confirmation created" 201 "$STATUS"
TEEN_CODE=$(jget code)
check "invite records the confirmation" 1 "$(sql "select age_confirmed_13_plus from fhc_family_invites where display_name='Teen'")"
req parent POST /api/family/invites '{"role":"adult","displayName":"Other parent"}'
check "adult invite needs no confirmation" 201 "$STATUS"

echo "Teen joins with their own login"
req teen POST /api/auth/signup '{"email":"teen@test.local","password":"teenpass12","displayName":"Teen"}'
TEEN_ID=$(jget user.id)
req teen POST /api/family/invites/accept "{\"code\":\"$TEEN_CODE\"}"
check "teen accepts invite" 200 "$STATUS"

echo "Managed child profile"
req parent POST /api/family/children '{"displayName":""}'
check "empty child name refused" 400 "$STATUS"
req parent POST /api/family/children '{"displayName":"Kid"}'
check "parent adds managed child" 201 "$STATUS"
KID_ID=$(jget id)
check "managed child has no email or password" "NULL NULL" "$(sql "select ifnull(email,'NULL'), ifnull(password_hash,'NULL') from fhc_users where id='$KID_ID'" | tr '\t' ' ')"
req parent GET /api/family/core
check "core lists the child as managed" true "$(php -r '$j=json_decode($argv[1],true); foreach($j["members"]??[] as $m){ if(($m["user_id"]??"")===$argv[2]){ echo json_encode((bool)($m["managed"]??false)); } }' "$BODY" "$KID_ID")"
req teen POST /api/family/children '{"displayName":"Sneaky"}'
check "a child cannot add a child profile" 403 "$STATUS"

echo "Child data across modules"
req parent POST /api/family/chores "{\"title\":\"Tidy up\",\"points\":3,\"assignedTo\":\"$KID_ID\"}"
CHORE_ID=$(jget id)
req parent POST /api/family/health/log "{\"memberId\":\"$KID_ID\",\"eventType\":\"Checkup\",\"note\":\"fine\"}"
check "health log for child" 201 "$STATUS"
req parent POST /api/family/health/medication "{\"memberId\":\"$KID_ID\",\"name\":\"Vitamin\",\"dose\":\"1\",\"schedule\":\"daily\"}"
check "medication for child" 201 "$STATUS"
req parent POST /api/family/allowance/entry "{\"memberUserId\":\"$KID_ID\",\"entryType\":\"parent_deposit\",\"amountCents\":500}"
check "allowance deposit for child" 201 "$STATUS"
sql "insert into fhc_family_locations (family_id, user_id, latitude, longitude, sharing_enabled) values ('$FAMILY_ID','$KID_ID',33.4,-112.0,1)"

echo "Removing the managed child deletes it"
req teen DELETE "/api/family/members/$KID_ID"
check "a child cannot remove members" 403 "$STATUS"
req parent DELETE "/api/family/members/$KID_ID"
check "parent removes managed child" 200 "$STATUS"
check "response says deleted" true "$(jget deleted)"
check "fhc_users row gone" 0 "$(sql "select count(*) from fhc_users where id='$KID_ID'")"
check "membership row gone" 0 "$(sql "select count(*) from fhc_family_members where user_id='$KID_ID'")"
check "health logs gone" 0 "$(sql "select count(*) from fhc_health_logs where member_id='$KID_ID'")"
check "medications gone" 0 "$(sql "select count(*) from fhc_medications where member_id='$KID_ID'")"
check "allowance ledger gone" 0 "$(sql "select count(*) from fhc_allowance_ledger where member_user_id='$KID_ID'")"
check "location gone" 0 "$(sql "select count(*) from fhc_family_locations where user_id='$KID_ID'")"
check "chore kept but unassigned" "1 NULL" "$(sql "select count(*), ifnull(max(assigned_to),'NULL') from fhc_chores where id='$CHORE_ID'" | tr '\t' ' ')"

echo "Removing a member with a login stays a soft removal"
req parent DELETE "/api/family/members/$TEEN_ID"
check "parent removes teen" 200 "$STATUS"
check "no hard delete reported" "" "$(jget deleted)"
check "teen account kept" 1 "$(sql "select count(*) from fhc_users where id='$TEEN_ID'")"
check "teen membership marked removed" removed "$(sql "select status from fhc_family_members where user_id='$TEEN_ID'")"
req teen POST /api/auth/login '{"email":"teen@test.local","password":"teenpass12"}'
check "teen can still sign in" 200 "$STATUS"

echo "Fallback: if the hard delete fails, the child is still removed softly"
req parent POST /api/family/children '{"displayName":"Kid2"}'
KID2_ID=$(jget id)
req parent POST /api/family/health/log "{\"memberId\":\"$KID2_ID\",\"eventType\":\"Checkup\",\"note\":\"x\"}"
# A ledger row created BY the child has no ON DELETE CASCADE, so deleting fhc_users fails.
sql "insert into fhc_allowance_ledger (id, family_id, member_user_id, created_by_user_id, entry_type, amount_cents, note) values ('blocker','$FAMILY_ID','$PARENT_ID','$KID2_ID','adjustment',1,'')"
req parent DELETE "/api/family/members/$KID2_ID"
check "removal still succeeds" 200 "$STATUS"
check "child user kept (delete rolled back)" 1 "$(sql "select count(*) from fhc_users where id='$KID2_ID'")"
check "membership marked removed" removed "$(sql "select status from fhc_family_members where user_id='$KID2_ID'")"
check "health log kept (rollback complete)" 1 "$(sql "select count(*) from fhc_health_logs where member_id='$KID2_ID'")"

echo "Guards"
req parent DELETE "/api/family/members/$PARENT_ID"
check "parent cannot remove themselves" 400 "$STATUS"
check "parent account intact" 1 "$(sql "select count(*) from fhc_users where id='$PARENT_ID'")"


finish
