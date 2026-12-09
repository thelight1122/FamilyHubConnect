#!/usr/bin/env bash
# Family Calendar: anyone adds events, adults or the creator change them,
# events can be for chosen members, weekly/monthly repeats, sports folded in.
source "$(dirname "$0")/lib.sh"
count() { php -r 'echo count(json_decode($argv[1],true)["events"]??[]);' "$BODY"; }
titles() { php -r 'echo implode("|",array_map(fn($e)=>$e["title"],json_decode($argv[1],true)["events"]??[]));' "$BODY"; }

echo "A family: parent, two children, and a stranger"
req parent POST /api/auth/signup '{"email":"calparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Cal Family","displayName":"Parent"}'
FAMILY_ID=$(sql "select id from fhc_families where name='Cal Family'")
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.cal","password":"kidpass123","confirmed13":true}'
KID_ID=$(jget id)
req kid POST /api/auth/login '{"identifier":"kid.cal","password":"kidpass123"}'
req parent POST /api/family/children/login '{"displayName":"Sib","username":"sib.cal","password":"sibpass123","confirmed13":true}'
SIB_ID=$(jget id)
req sib POST /api/auth/login '{"identifier":"sib.cal","password":"sibpass123"}'
req stranger POST /api/auth/signup '{"email":"calstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Cal Family","displayName":"Stranger"}'

echo "Adding"
req parent POST /api/family/calendar '{"title":"","startsAt":"2027-01-05T09:00"}'
check "a title is required" 400 "$STATUS"
req parent POST /api/family/calendar '{"title":"Bad","startsAt":"tomorrow"}'
check "a bad date is refused" 400 "$STATUS"
req parent POST /api/family/calendar '{"title":"Bad","startsAt":"2027-01-05T09:00","endsAt":"2027-01-05T08:00"}'
check "ending before starting is refused" 400 "$STATUS"
req parent POST /api/family/calendar '{"title":"Family dinner","startsAt":"2027-01-05T18:00","endsAt":"2027-01-05T19:30","location":"Grandma"}'
check "parent adds an event for everyone" 200 "$STATUS"
DINNER=$(jget id)
req parent POST /api/family/calendar "{\"title\":\"Dentist\",\"startsAt\":\"2027-01-07T15:00\",\"memberIds\":[\"$KID_ID\"]}"
check "parent adds an event for Kid only" 200 "$STATUS"
DENTIST=$(jget id)
req kid POST /api/family/calendar '{"title":"Sleepover","startsAt":"2027-01-09","allDay":true}'
check "a child can add an event" 200 "$STATUS"
SLEEP=$(jget id)
req stranger POST /api/family/calendar "{\"title\":\"Sneaky\",\"startsAt\":\"2027-01-09T10:00\",\"memberIds\":[\"$KID_ID\"]}"
check "members must be from your family" 400 "$STATUS"

echo "Who sees what"
req parent GET '/api/family/calendar?from=2027-01-01&to=2027-01-31'
check "the parent sees all three" "Family dinner|Dentist|Sleepover" "$(titles)"
req kid GET '/api/family/calendar?from=2027-01-01&to=2027-01-31'
check "Kid sees their dentist visit" "Family dinner|Dentist|Sleepover" "$(titles)"
req sib GET '/api/family/calendar?from=2027-01-01&to=2027-01-31'
check "Sib does not see Kid's dentist visit" "Family dinner|Sleepover" "$(titles)"
req stranger GET '/api/family/calendar?from=2027-01-01&to=2027-01-31'
check "another family sees nothing" 0 "$(count)"
req parent GET '/api/family/calendar?from=2027-01-01&to=2027-06-30'
check "a range over 62 days is refused" 400 "$STATUS"

echo "Changing and removing"
req sib POST "/api/family/calendar/$SLEEP" '{"title":"Hijack","startsAt":"2027-01-09","allDay":true}'
check "another child cannot change it" 403 "$STATUS"
req kid POST "/api/family/calendar/$SLEEP" '{"title":"Sleepover at Sam","startsAt":"2027-01-09","allDay":true}'
check "the child who added it can change it" 200 "$STATUS"
req kid DELETE "/api/family/calendar/$DINNER"
check "a child cannot remove an adult's event" 403 "$STATUS"
req parent DELETE "/api/family/calendar/$SLEEP"
check "an adult can remove a child's event" 200 "$STATUS"
req stranger DELETE "/api/family/calendar/$DENTIST"
check "another family cannot remove it" 404 "$STATUS"

echo "Repeats"
req parent POST /api/family/calendar '{"title":"Practice","startsAt":"2027-01-04T16:00","repeat":"weekly","repeatUntil":"2027-01-25"}'
check "weekly practice added" 200 "$STATUS"
req parent GET '/api/family/calendar?from=2027-01-10&to=2027-02-28'
check "Practice on Jan 11, 18 and 25 only" "2027-01-11T16:00|2027-01-18T16:00|2027-01-25T16:00" \
  "$(php -r 'echo implode("|",array_map(fn($e)=>$e["starts_at"],array_values(array_filter(json_decode($argv[1],true)["events"],fn($e)=>$e["title"]==="Practice"))));' "$BODY")"
req parent POST /api/family/calendar '{"title":"Rent","startsAt":"2027-01-31","allDay":true,"repeat":"monthly"}'
req parent GET '/api/family/calendar?from=2027-01-30&to=2027-03-31'
check "monthly on the 31st skips February" "2027-01-31T00:00|2027-03-31T00:00" \
  "$(php -r 'echo implode("|",array_map(fn($e)=>$e["starts_at"],array_values(array_filter(json_decode($argv[1],true)["events"],fn($e)=>$e["title"]==="Rent"))));' "$BODY")"
req parent POST /api/family/calendar '{"title":"Bad","startsAt":"2027-01-04T16:00","repeat":"daily"}'
check "only weekly or monthly repeats" 400 "$STATUS"

echo "Sports events show on the calendar"
sql "insert into fhc_sports_teams (id, family_id, name) values ('team1','$FAMILY_ID','Tigers')"
sql "insert into fhc_sports_events (id, team_id, family_id, kind, title, starts_at) values ('ev1','team1','$FAMILY_ID','game','Home game','2027-01-16T10:00')"
req kid GET '/api/family/calendar?from=2027-01-16&to=2027-01-16'
check "the game is on the calendar" "Tigers: Home game" "$(titles)"
check "sports events are not editable here" false "$(jget events.0.can_edit)"

finish
