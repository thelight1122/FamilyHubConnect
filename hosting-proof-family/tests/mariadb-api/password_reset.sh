#!/usr/bin/env bash
# Password reset by email: the request never reveals whether an account exists;
# the emailed link works once, for an hour, and signs the account out everywhere.
# Run through run.sh (it sets MAIL_LOG, where the test config writes emails).
source "$(dirname "$0")/lib.sh"
: > "$MAIL_LOG"
mails() { wc -l < "$MAIL_LOG" | tr -d ' '; }
last_token() { tail -n 1 "$MAIL_LOG" | php -r 'preg_match("/token=([a-f0-9]{64})/", json_decode(stream_get_contents(STDIN), true)["text"] ?? "", $m); echo $m[1] ?? "";'; }

echo "An account"
req parent POST /api/auth/signup '{"email":"reset@test.local","password":"oldpass123","displayName":"Parent"}'
check "signed up" 201 "$STATUS"

echo "Requesting a reset"
req anon POST /api/auth/password-reset/request '{"email":"not-an-email"}'
check "invalid email refused" 400 "$STATUS"
req anon POST /api/auth/password-reset/request '{"email":"nobody@test.local"}'
check "unknown email gets the same reply" 200 "$STATUS"
check "and no email is sent" 0 "$(mails)"
req anon POST /api/auth/password-reset/request '{"email":"  Reset@Test.local "}'
check "known email (any case) gets the same reply" 200 "$STATUS"
check "one email sent" 1 "$(mails)"
check "sent to the account" reset@test.local "$(tail -n 1 "$MAIL_LOG" | php -r 'echo json_decode(stream_get_contents(STDIN), true)["to"];')"
check "link uses the configured site" 1 "$(grep -c 'https://staging.test/reset-password?token=' "$MAIL_LOG")"
TOKEN1=$(last_token)
check "only a hash is stored" 1 "$(sql "select count(*) from fhc_password_resets where token_hash=sha2('$TOKEN1',256)")"

echo "Choosing a new password"
req anon POST /api/auth/password-reset/confirm "{\"token\":\"$TOKEN1\",\"password\":\"short\"}"
check "short password refused" 400 "$STATUS"
req anon POST /api/auth/password-reset/confirm '{"token":"abc","password":"newpass123"}'
check "malformed link refused" reset_link_invalid "$(jget error)"
req anon POST /api/auth/password-reset/confirm "{\"token\":\"$TOKEN1\",\"password\":\"newpass123\"}"
check "new password set" 200 "$STATUS"
req parent GET /api/auth/me
check "the old session is signed out" "" "$(jget user)"
req parent2 POST /api/auth/login '{"identifier":"reset@test.local","password":"oldpass123"}'
check "old password no longer works" 401 "$STATUS"
req parent2 POST /api/auth/login '{"identifier":"reset@test.local","password":"newpass123"}'
check "new password works" 200 "$STATUS"
req anon POST /api/auth/password-reset/confirm "{\"token\":\"$TOKEN1\",\"password\":\"another123\"}"
check "a used link does not work again" reset_link_invalid "$(jget error)"

echo "Expiry and limits"
req anon POST /api/auth/password-reset/request '{"email":"reset@test.local"}'
TOKEN2=$(last_token)
sql "update fhc_password_resets set expires_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE where token_hash=sha2('$TOKEN2',256)"
req anon POST /api/auth/password-reset/confirm "{\"token\":\"$TOKEN2\",\"password\":\"newpass456\"}"
check "an expired link does not work" reset_link_invalid "$(jget error)"
req anon POST /api/auth/password-reset/request '{"email":"reset@test.local"}'
req anon POST /api/auth/password-reset/request '{"email":"reset@test.local"}'
check "the 4th request in an hour still gets the same reply" 200 "$STATUS"
check "but only 3 emails go out in an hour" 3 "$(mails)"

finish
