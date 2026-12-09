#!/usr/bin/env bash
# Adults decide whether a child's location is shared; the child can neither
# start nor stop it. Adults share and stop their own.
source "$(dirname "$0")/lib.sh"

echo "A parent, two children with logins, and a stranger"
req parent POST /api/auth/signup '{"email":"locparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Loc Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.loc","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
req parent POST /api/family/children/login '{"displayName":"Sib","username":"sib.loc","password":"sibpass123","confirmed13":true}'
SIB_ID=$(jget id)
PARENT_ID=$(sql "select id from fhc_users where email='locparent@test.local'")
req kid POST /api/auth/login '{"identifier":"kid.loc","password":"kidpass123"}'
req sib POST /api/auth/login '{"identifier":"sib.loc","password":"sibpass123"}'
req stranger POST /api/auth/signup '{"email":"locstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Loc Family","displayName":"Stranger"}'
kidrows() { sql "select count(*) from fhc_family_locations where user_id='$KID_ID'"; }

echo "Off by default"
req kid GET /api/family/core
check "the child's sharing starts off" false "$(jget membership.location_sharing)"
req kid POST /api/family/locations '{"latitude":33.4,"longitude":-112.0}'
check "a child cannot share until an adult turns it on" 403 "$STATUS"

echo "Who can switch it"
req kid POST "/api/family/members/$KID_ID/location-sharing" '{"enabled":true}'
check "a child cannot turn their own sharing on" 403 "$STATUS"
req stranger POST "/api/family/members/$KID_ID/location-sharing" '{"enabled":true}'
check "another family's adult cannot" 404 "$STATUS"
req parent POST "/api/family/members/$PARENT_ID/location-sharing" '{"enabled":true}'
check "only children have this switch" 404 "$STATUS"
req parent POST "/api/family/members/$KID_ID/location-sharing" '{"enabled":"yes"}'
check "on or off must be true or false" 400 "$STATUS"
req parent POST "/api/family/members/$KID_ID/location-sharing" '{"enabled":true}'
check "the parent turns Kid's sharing on" 200 "$STATUS"
req kid GET /api/family/core
check "Kid's app sees it is on" true "$(jget membership.location_sharing)"
req parent GET /api/family/core
check "the parent sees it on Kid's member row" true "$(member "$KID_ID" location_sharing)"

echo "Sharing while on"
req kid POST /api/family/locations '{"latitude":33.4,"longitude":-112.0}'
check "Kid's app reports a location" 200 "$STATUS"
check "Kid is on the map" 1 "$(kidrows)"
req sib POST /api/family/locations '{"latitude":33.4,"longitude":-112.0}'
check "Sib (still off) cannot" 403 "$STATUS"
req kid DELETE /api/family/locations
check "Kid cannot stop sharing" 403 "$STATUS"
check "Kid is still on the map" 1 "$(kidrows)"

echo "Switching off"
req parent POST "/api/family/members/$KID_ID/location-sharing" '{"enabled":false}'
check "the parent turns it off" 200 "$STATUS"
check "Kid's last location is removed" 0 "$(kidrows)"
req kid POST /api/family/locations '{"latitude":33.4,"longitude":-112.0}'
check "Kid's app can no longer report" 403 "$STATUS"

echo "Adults share their own"
req parent POST /api/family/locations '{"latitude":33.5,"longitude":-112.1}'
check "parent shares" 200 "$STATUS"
req parent DELETE /api/family/locations
check "parent stops" 200 "$STATUS"

finish
