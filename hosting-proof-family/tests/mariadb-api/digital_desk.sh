#!/usr/bin/env bash
# Digital Desk: assignments per child, the adult-set learning profile, and the
# AI Tutor (through the fake Ollama), with the privacy rules between children.
source "$(dirname "$0")/lib.sh"
uid() { sql "select id from fhc_users where email='$1' or username='$1'"; }
count() { php -r '$v=json_decode($argv[1],true); foreach(explode(".",$argv[2]) as $k) $v=$v[$k]??[]; echo count($v);' "$BODY" "$1"; }
LAST() { php -r '$j=json_decode(file_get_contents($argv[1]),true); $m=$j["messages"]; echo $argv[2]==="system"?$m[0]["content"]:count($m);' "$(cygpath -w "$FAKE_AI_LAST" 2>/dev/null || echo "$FAKE_AI_LAST")" "$1"; }

echo "A family: parent, two children, and a stranger"
req parent POST /api/auth/signup '{"email":"deskparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Desk Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.desk","password":"kidpass123","confirmed13":true}'
req kid POST /api/auth/login '{"identifier":"kid.desk","password":"kidpass123"}'
req parent POST /api/family/children/login '{"displayName":"Sib","username":"sib.desk","password":"sibpass123","confirmed13":true}'
req sib POST /api/auth/login '{"identifier":"sib.desk","password":"sibpass123"}'
req stranger POST /api/auth/signup '{"email":"deskstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Desk Family","displayName":"Stranger"}'
KID=$(uid kid.desk); SIB=$(uid sib.desk)

echo "Opening a desk"
req kid GET /api/family/desk
check "a child opens their own desk" Kid "$(jget child.name)"
check "a child gets no list of children" 0 "$(count children)"
check "the AI shows as connected" true "$(jget ai_connected)"
req parent GET /api/family/desk
check "an adult starts on the first child" Kid "$(jget child.name)"
check "an adult can switch between children" 2 "$(count children)"
req sib GET "/api/family/desk?child=$KID"
check "a child cannot open a sibling's desk" 404 "$STATUS"
req stranger GET "/api/family/desk?child=$KID"
check "another family cannot open the desk" 404 "$STATUS"

echo "Assignments"
req kid POST /api/family/desk/assignments '{"title":"Fractions worksheet","subject":"Math","dueDate":"2027-01-12"}'
check "a child adds their own assignment" 201 "$STATUS"
A1=$(jget id)
req kid POST /api/family/desk/assignments '{"title":"Read chapter 3","subject":"Reading","dueDate":"2027-01-10"}'
A2=$(jget id)
req kid POST /api/family/desk/assignments "{\"childId\":\"$SIB\",\"title\":\"x\"}"
check "a child cannot add to a sibling's desk" 404 "$STATUS"
req parent POST /api/family/desk/assignments "{\"childId\":\"$SIB\",\"title\":\"Spelling list\",\"subject\":\"Spelling\"}"
check "an adult adds to a child's desk" 201 "$STATUS"
req parent POST /api/family/desk/assignments "{\"childId\":\"$KID\",\"title\":\"\"}"
check "an assignment needs a title" 400 "$STATUS"
req parent POST /api/family/desk/assignments "{\"childId\":\"$KID\",\"title\":\"x\",\"dueDate\":\"2027-02-30\"}"
check "a bad due date is refused" 400 "$STATUS"
req stranger POST /api/family/desk/assignments "{\"childId\":\"$KID\",\"title\":\"x\"}"
check "another family cannot add assignments" 404 "$STATUS"
req kid GET /api/family/desk
check "the soonest due comes first" "Read chapter 3" "$(jget assignments.0.title)"
check "the child sees only their own" 2 "$(count assignments)"
req kid POST "/api/family/desk/assignments/$A2/done"
check "a child marks their work done" done "$(jget status)"
req sib POST "/api/family/desk/assignments/$A1/done"
check "a sibling cannot mark it" 404 "$STATUS"
req kid GET /api/family/desk
check "done work moves to the end" "Read chapter 3" "$(jget assignments.1.title)"
req parent POST "/api/family/desk/assignments/$A2/todo"
check "an adult can reopen it" todo "$(jget status)"
req kid DELETE "/api/family/desk/assignments/$A1"
check "a child removes their own assignment" 200 "$STATUS"

echo "Learning profile"
req kid POST /api/family/desk/profile "{\"childId\":\"$KID\",\"grade\":\"12th grade\"}"
check "a child cannot set the profile" 403 "$STATUS"
req parent POST /api/family/desk/profile "{\"childId\":\"$KID\",\"grade\":\"4th grade\",\"learningStyle\":\"with pictures and examples\",\"focus\":\"times tables\"}"
check "an adult sets the profile" 200 "$STATUS"
req kid GET /api/family/desk
check "the profile comes back" "4th grade" "$(jget profile.grade)"

echo "AI Tutor"
req kid POST /api/family/desk/tutor '{"subject":"Math","message":"What is 7 x 8?"}'
check "the tutor answers" "FAKE(gemma3:1b): What is 7 x 8?" "$(jget text)"
R1=$(jget id)
SYS=$(LAST system)
check "the tutor knows the grade" yes "$([[ $SYS == *"a student in 4th grade"* ]] && echo yes)"
check "the tutor knows the learning style" yes "$([[ $SYS == *"with pictures and examples"* ]] && echo yes)"
check "the tutor knows the family's focus" yes "$([[ $SYS == *"times tables"* ]] && echo yes)"
check "the tutor is told not to just give answers" yes "$([[ $SYS == *"work it out themselves"* ]] && echo yes)"
req kid POST /api/family/desk/tutor '{"subject":"Math","message":"I still do not get it"}'
check "the conversation carries on" 4 "$(LAST count)"
req kid POST "/api/family/desk/tutor/$R1/feedback" '{"helped":false}'
check "a child says an answer didn't help" 200 "$STATUS"
req sib POST "/api/family/desk/tutor/$R1/feedback" '{"helped":true}'
check "a sibling cannot rate it" 404 "$STATUS"
req kid GET /api/family/desk
check "Math is tracked as harder" "Math:2:1" "$(php -r '$h=json_decode($argv[1],true)["help"][0]; echo $h["subject"].":".$h["questions"].":".$h["confused"];' "$BODY")"
check "the answer remembers it didn't help" false "$(jget messages.1.helped)"
req kid POST /api/family/desk/tutor '{"subject":"Reading","message":"What is a noun?"}'
check "the tutor goes slower where it was hard" yes "$([[ $(LAST system) == *"harder lately, so go slower there: Math"* ]] && echo yes)"
req sib POST /api/family/desk/tutor "{\"childId\":\"$KID\",\"message\":\"hi\"}"
check "a child cannot ask as a sibling" 404 "$STATUS"
req parent POST /api/family/desk/tutor "{\"childId\":\"$KID\",\"subject\":\"Math\",\"message\":\"Help with 9 x 6\"}"
check "an adult can ask alongside the child" 200 "$STATUS"
req parent GET "/api/family/desk?child=$KID"
check "the adult can read the conversation" 8 "$(count messages)"
check "messages run oldest first" "What is 7 x 8?" "$(jget messages.0.content)"
req kid POST /api/family/desk/tutor '{"message":""}'
check "an empty question is refused" 400 "$STATUS"
touch "$FAKE_AI_DOWN"
req kid POST /api/family/desk/tutor '{"message":"Are you there?"}'
check "a broken model gives a clear error" 502 "$STATUS"
rm -f "$FAKE_AI_DOWN"
check "a failed question is not saved" 8 "$(sql "select count(*) from fhc_tutor_messages where child_id='$KID'")"
sql "insert into fhc_tutor_messages (id, family_id, child_id, sender, content) select concat('bulk', seq), family_id, '$SIB', 'child', 'q' from seq_1_to_60, (select family_id from fhc_family_members where user_id='$SIB') f"
req sib POST /api/family/desk/tutor '{"message":"one more"}'
check "a daily limit stops endless questions" 429 "$STATUS"

echo "Clearing the history"
req kid DELETE "/api/family/desk/tutor?child=$KID"
check "a child cannot clear the history" 403 "$STATUS"
req parent DELETE "/api/family/desk/tutor?child=$KID"
check "an adult clears a child's history" 200 "$STATUS"
req kid GET /api/family/desk
check "the conversation is gone" 0 "$(count messages)"

finish
