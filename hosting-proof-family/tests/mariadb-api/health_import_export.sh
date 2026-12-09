#!/usr/bin/env bash
# Health HQ export (your own record, or a child's for adults) and CSV import (adults).
source "$(dirname "$0")/lib.sh"
uid() { sql "select id from fhc_users where email='$1' or username='$1'"; }

echo "A family: parent, a child, and a stranger"
req parent POST /api/auth/signup '{"email":"hparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Health Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.health","password":"kidpass123","confirmed13":true}'
req kid POST /api/auth/login '{"identifier":"kid.health","password":"kidpass123"}'
req stranger POST /api/auth/signup '{"email":"hstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Health Family","displayName":"Stranger"}'
PARENT=$(uid hparent@test.local); KID=$(uid kid.health)

echo "Import"
req kid POST /api/family/health/import "{\"memberId\":\"$KID\",\"rows\":[{\"record\":\"event\",\"date\":\"2026-11-01\",\"type\":\"Illness\",\"note\":\"x\"}]}"
check "a child cannot import" 403 "$STATUS"
req stranger POST /api/family/health/import "{\"memberId\":\"$KID\",\"rows\":[{\"record\":\"event\",\"date\":\"2026-11-01\",\"type\":\"Illness\",\"note\":\"x\"}]}"
check "another family cannot import into the child" 404 "$STATUS"
req parent POST /api/family/health/import "{\"memberId\":\"$KID\",\"rows\":[]}"
check "an empty file is refused" 400 "$STATUS"
req parent POST /api/family/health/import "{\"memberId\":\"$KID\",\"rows\":[
 {\"record\":\"event\",\"date\":\"2026-11-01\",\"type\":\"Illness\",\"note\":\"Fever, \\\"high\\\"\"},
 {\"record\":\"event\",\"date\":\"2026-10-15 09:30\",\"type\":\"Doctor Visit\",\"note\":\"Checkup\"},
 {\"record\":\"Medication\",\"medication\":\"Amoxicillin\",\"dose\":\"250 mg\",\"schedule\":\"twice a day\"},
 {\"record\":\"event\",\"date\":\"11/01/2026\",\"type\":\"Injury\",\"note\":\"bad date\"},
 {\"record\":\"medication\",\"medication\":\"\"},
 {\"record\":\"allergy\",\"note\":\"peanuts\"}]}"
check "an adult imports a child's file" 200 "$STATUS"
check "two events imported" 2 "$(jget events)"
check "one medication imported" 1 "$(jget medications)"
check "three rows skipped" 3 "$(php -r 'echo count(json_decode($argv[1],true)["skipped"]);' "$BODY")"
check "a skipped row names its file row" 5 "$(jget skipped.0.row)"

echo "Export"
req parent GET "/api/family/health/export?member=$KID"
check "the adult exports the child" 200 "$STATUS"
check "export names the child" Kid "$(jget member.name)"
check "events come oldest first" "Doctor Visit" "$(jget logs.0.event_type)"
check "the date is kept" "2026-10-15 09:30:00" "$(jget logs.0.logged_at)"
check "quotes survive" 'Fever, "high"' "$(jget logs.1.note)"
check "the medication is exported" "Amoxicillin" "$(jget medications.0.name)"
req kid GET /api/family/health/export
check "a child exports their own record" 2 "$(php -r 'echo count(json_decode($argv[1],true)["logs"]);' "$BODY")"
req kid GET "/api/family/health/export?member=$PARENT"
check "a child cannot export an adult's record" 404 "$STATUS"
req stranger GET "/api/family/health/export?member=$KID"
check "another family cannot export the child" 404 "$STATUS"
req parent GET /api/family/health/export
check "an adult exports their own record" Parent "$(jget member.name)"

echo "Privacy of the health list"
req parent POST /api/family/health/log "{\"memberId\":\"$PARENT\",\"eventType\":\"Doctor Visit\",\"note\":\"parent private\"}"
check "an adult logs their own event" 201 "$STATUS"
req kid POST /api/family/health/log "{\"memberId\":\"$PARENT\",\"eventType\":\"Illness\",\"note\":\"forged\"}"
check "a child cannot log for an adult" 404 "$STATUS"
req kid POST /api/family/health/log '{"eventType":"Injury","note":"scraped knee"}'
check "a child logs their own event" 201 "$STATUS"
req stranger POST /api/family/health/log "{\"memberId\":\"$KID\",\"eventType\":\"Illness\",\"note\":\"x\"}"
check "another family cannot log for the child" 404 "$STATUS"
req parent POST /api/family/health/medication "{\"memberId\":\"$PARENT\",\"name\":\"Statin\"}"
check "an adult adds their own medication" 201 "$STATUS"
req parent POST /api/family/health/medication "{\"memberId\":\"$(uid hstranger@test.local)\",\"name\":\"X\"}"
check "an adult cannot add medication for another family" 404 "$STATUS"
req kid GET /api/family/health
check "the child's list has no adult entries" 0 "$(php -r '$j=json_decode($argv[1],true); echo count(array_filter(array_merge($j["logs"],$j["medications"]),fn($r)=>$r["member_id"]!==$argv[2]));' "$BODY" "$KID")"
check "the child still sees their own entries" 3 "$(php -r 'echo count(json_decode($argv[1],true)["logs"]);' "$BODY")"
req parent GET /api/family/health
check "the adult sees their own and the child's entries" 4 "$(php -r 'echo count(json_decode($argv[1],true)["logs"]);' "$BODY")"
check "the adult sees both medications" 2 "$(php -r 'echo count(json_decode($argv[1],true)["medications"]);' "$BODY")"
req stranger GET /api/family/health
check "another family sees nothing" 0 "$(php -r 'echo count(json_decode($argv[1],true)["logs"]);' "$BODY")"

finish
