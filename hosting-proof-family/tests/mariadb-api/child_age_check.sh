#!/usr/bin/env bash
# Age check for child logins created before the 13+ rule. Starts from the schema
# without mariadb114_child_age_check.sql, seeds old-style data, then applies it.
# Run through run.sh.
source "$(dirname "$0")/lib.sh"

login() { TOK[$1]=""; req "$1" POST /api/auth/login "{\"email\":\"$1@test.local\",\"password\":\"password123\"}"; }

echo "Seed data as it exists before this change"
HASH=$(php -r 'echo password_hash("password123", PASSWORD_DEFAULT);')
F=f0000000000000000000000000000001
P=a0000000000000000000000000000001   # parent
OLD=c0000000000000000000000000000001 # child login from before the 13+ rule
OLD2=c0000000000000000000000000000002
NEW=c0000000000000000000000000000003 # child who joined from a confirmed 13+ invite
sql "
INSERT INTO fhc_users (id, email, password_hash, display_name, family_role) VALUES
  ('$P','parent@test.local','$HASH','Parent','adult'),
  ('$OLD','oldkid@test.local','$HASH','Old kid','child'),
  ('$OLD2','oldkid2@test.local','$HASH','Old kid 2','child'),
  ('$NEW','newteen@test.local','$HASH','New teen','child');
INSERT INTO fhc_families (id, name, created_by_user_id) VALUES ('$F','Legacy Family','$P');
INSERT INTO fhc_family_members (family_id, user_id, role, display_name, status) VALUES
  ('$F','$P','owner','Parent','active'),
  ('$F','$OLD','child','Old kid','active'),
  ('$F','$OLD2','child','Old kid 2','active'),
  ('$F','$NEW','child','New teen','active');
INSERT INTO fhc_family_invites (id, family_id, created_by_user_id, code, code_hash, role, display_name, expires_at, used_at, used_by_user_id, age_confirmed_13_plus) VALUES
  ('i1','$F','$P','OLDCODE1',SHA2('OLDCODE1',256),'child','Old kid', UTC_TIMESTAMP() + INTERVAL 7 DAY, UTC_TIMESTAMP(), '$OLD', 0),
  ('i2','$F','$P','OLDCODE2',SHA2('OLDCODE2',256),'child','Old kid 2', UTC_TIMESTAMP() + INTERVAL 7 DAY, UTC_TIMESTAMP(), '$OLD2', 0),
  ('i3','$F','$P','NEWCODE1',SHA2('NEWCODE1',256),'child','New teen', UTC_TIMESTAMP() + INTERVAL 7 DAY, UTC_TIMESTAMP(), '$NEW', 1);
INSERT INTO fhc_sessions (id, user_id, token_hash, csrf_token, expires_at) VALUES
  ('s1','$OLD',SHA2('x',256),'c',UTC_TIMESTAMP() + INTERVAL 1 DAY),
  ('s2','$NEW',SHA2('y',256),'c',UTC_TIMESTAMP() + INTERVAL 1 DAY);"

echo "Apply mariadb114_child_age_check.sql"
apply_sql mariadb114_child_age_check.sql && echo "  applied"
check "child from confirmed invite is marked confirmed" 1 "$(sql "select age_confirmed_13_plus from fhc_family_members where user_id='$NEW'")"
check "old child login is not confirmed" 0 "$(sql "select age_confirmed_13_plus from fhc_family_members where user_id='$OLD'")"
check "old child's session was signed out" 0 "$(sql "select count(*) from fhc_sessions where user_id='$OLD'")"
check "confirmed teen's session kept" 1 "$(sql "select count(*) from fhc_sessions where user_id='$NEW'")"
apply_sql mariadb114_child_age_check.sql && check "SQL file is safe to run twice" 0 0

echo "Old child logins are paused"
login oldkid
check "old child cannot sign in" 403 "$STATUS"
check "error explains the age check" age_check_required "$(jget error)"
login newteen
check "confirmed teen signs in" 200 "$STATUS"
# A session that already existed for an unconfirmed child is refused.
sql "INSERT INTO fhc_sessions (id, user_id, token_hash, csrf_token, expires_at) VALUES ('s3','$OLD2',SHA2('$(printf 'a%.0s' {1..64})',256),'c',UTC_TIMESTAMP() + INTERVAL 1 DAY)"
TOK[sneak]=$(printf 'a%.0s' {1..64}); CSRF[sneak]=c
req sneak GET /api/auth/me
check "an existing session of an unconfirmed child is ignored" "" "$(jget user.id)"
req sneak GET /api/family/core
check "it cannot read family data" 401 "$STATUS"

echo "Parent sees who needs an age check"
login parent
req parent GET /api/family/core
check "old child flagged" true "$(member $OLD needs_age_check)"
check "confirmed teen not flagged" false "$(member $NEW needs_age_check)"
check "parent not flagged" false "$(member $P needs_age_check)"

echo "Guards"
req newteen POST "/api/family/members/$OLD/age" '{"decision":"13_plus"}'
check "a child cannot settle an age check" 403 "$STATUS"
req parent POST "/api/family/members/$OLD/age" '{"decision":"maybe"}'
check "unknown decision refused" 400 "$STATUS"
req parent POST "/api/family/members/$P/age" '{"decision":"under_13"}'
check "an adult cannot be turned into a child profile" 404 "$STATUS"
check "parent account untouched" "parent@test.local" "$(sql "select email from fhc_users where id='$P'")"

echo "Parent confirms 13+"
req parent POST "/api/family/members/$OLD/age" '{"decision":"13_plus"}'
check "confirmation accepted" 200 "$STATUS"
check "confirmation recorded with who confirmed" "1 $P" "$(sql "select age_confirmed_13_plus, age_confirmed_by_user_id from fhc_family_members where user_id='$OLD'" | tr '\t' ' ')"
login oldkid
check "child signs in after confirmation" 200 "$STATUS"

echo "Parent says under 13"
req parent POST "/api/family/members/$OLD2/age" '{"decision":"under_13"}'
check "under-13 decision accepted" 200 "$STATUS"
check "login removed (no email, no password)" "NULL NULL" "$(sql "select ifnull(email,'NULL'), ifnull(password_hash,'NULL') from fhc_users where id='$OLD2'" | tr '\t' ' ')"
check "now a managed profile" 1 "$(sql "select managed from fhc_family_members where user_id='$OLD2'")"
check "sessions removed" 0 "$(sql "select count(*) from fhc_sessions where user_id='$OLD2'")"
login oldkid2
check "former login refused" 401 "$STATUS"
req parent GET /api/family/core
check "shown as managed, no longer flagged" "true false" "$(member $OLD2 managed) $(member $OLD2 needs_age_check)"
req parent DELETE "/api/family/members/$OLD2"
check "converted profile can be fully removed" true "$(jget deleted)"
check "its user row is gone" 0 "$(sql "select count(*) from fhc_users where id='$OLD2'")"
check "the invite it used is kept" 1 "$(sql "select count(*) from fhc_family_invites where id='i2'")"

echo "New invites still work end to end"
req parent POST /api/family/invites '{"role":"child","displayName":"Fresh","childIs13Plus":true}'
CODE=$(jget code)
req fresh POST /api/auth/signup '{"email":"fresh@test.local","password":"password123","displayName":"Fresh"}'
req fresh POST /api/family/invites/accept "{\"code\":\"$CODE\"}"
check "teen accepts a confirmed invite" 200 "$STATUS"
check "membership is confirmed" 1 "$(sql "select age_confirmed_13_plus from fhc_family_members m join fhc_users u on u.id=m.user_id where u.email='fresh@test.local'")"
login fresh
check "teen can sign in" 200 "$STATUS"


finish
