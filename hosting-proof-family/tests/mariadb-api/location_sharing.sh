#!/usr/bin/env bash
# A child shares their location but can't switch it off; an adult can.
source "$(dirname "$0")/lib.sh"

echo "A parent and a child with a login"
req parent POST /api/auth/signup '{"email":"locparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Loc Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.loc","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
PARENT_ID=$(sql "select id from fhc_users where email='locparent@test.local'")
req kid POST /api/auth/login '{"identifier":"kid.loc","password":"kidpass123"}'

echo "Sharing"
req kid POST /api/family/locations '{"latitude":33.4,"longitude":-112.0}'
check "child shares" 200 "$STATUS"
req parent POST /api/family/locations '{"latitude":33.5,"longitude":-112.1}'
check "parent shares" 200 "$STATUS"

echo "Stopping"
req kid DELETE /api/family/locations
check "child cannot stop sharing" 403 "$STATUS"
check "child's location still shared" 1 "$(sql "select count(*) from fhc_family_locations where user_id='$KID_ID'")"
req parent DELETE /api/family/locations
check "adult can stop sharing" 200 "$STATUS"
check "adult's location removed" 0 "$(sql "select count(*) from fhc_family_locations where user_id='$PARENT_ID'")"

finish
