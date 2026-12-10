#!/usr/bin/env bash
# Runs the real PHP API (deploy/cpanel-staging/api/index.php) against a throwaway
# MariaDB 11.4 in Docker and drives it over HTTP like the app does.
#
# Needs: bash, curl, Docker, and PHP 8.x with the pdo_mysql, mbstring and fileinfo extensions
# (loaded here from PHP's own ext folder if they are not enabled).
#
#   bash hosting-proof-family/tests/mariadb-api/run.sh
#
# Env: FHC_TEST_DB_PORT (default 33061), FHC_TEST_API_PORT (default 8099).
# The database user gets SELECT/INSERT/UPDATE/DELETE only, like production.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
# Windows PHP cannot open Git Bash paths like /g/...; pwd -W gives G:/... there.
ROOT_FOR_PHP="$(cd "$ROOT" && (pwd -W 2>/dev/null || pwd))"
export SQL_DIR="$ROOT/sql"
export CONTAINER=fhc-mariadb-api-test
DB_PORT=${FHC_TEST_DB_PORT:-33061}
API_PORT=${FHC_TEST_API_PORT:-8099}
AI_PORT=${FHC_TEST_AI_PORT:-8098}
GOOGLE_PORT=${FHC_TEST_GOOGLE_PORT:-8097}
export BASE="http://127.0.0.1:$API_PORT"
WORK=$(mktemp -d)
mkdir -p "$WORK/media"
MEDIA_FOR_PHP="$(cd "$WORK/media" && (pwd -W 2>/dev/null || pwd))"
export MEDIA_DIR="$WORK/media"
export MAIL_LOG="$WORK/mail.log"
PHP_PID=""
AI_PID=""
GOOGLE_PID=""

# Schema files in production order. child_age_check.sh applies child_age_check itself.
BASE_SQL=(auth_and_core chores_rewards_invites family_modules locations allowance_ledger managed_child_profiles child_usernames location_sharing_control child_mode)
ALL_SQL=("${BASE_SQL[@]}" child_age_check family_bank accountability creator_studio media_attachments password_reset loan_repayments family_announcements family_calendar meals_shopping digital_desk play_billing billing_rtdn_fair_schedule)

cleanup() {
  [[ -n "$PHP_PID" ]] && kill "$PHP_PID" 2>/dev/null
  [[ -n "$AI_PID" ]] && kill "$AI_PID" 2>/dev/null
  [[ -n "$GOOGLE_PID" ]] && kill "$GOOGLE_PID" 2>/dev/null
  docker rm -f "$CONTAINER" >/dev/null 2>&1
  rm -rf "$WORK"
}
trap cleanup EXIT

root_sql() { docker exec "$CONTAINER" mariadb -uroot -prootpw -e "$1"; }

load_schema() { # file names without the mariadb114_ prefix
  root_sql "DROP DATABASE IF EXISTS fhc_test; CREATE DATABASE fhc_test;" || return 1
  local f
  for f in "$@"; do
    docker exec -i "$CONTAINER" mariadb -uroot -prootpw fhc_test < "$SQL_DIR/mariadb114_$f.sql" \
      || { echo "Loading mariadb114_$f.sql failed"; return 1; }
  done
}

echo "Starting MariaDB 11.4"
docker rm -f "$CONTAINER" >/dev/null 2>&1
docker run -d --name "$CONTAINER" -e MARIADB_ROOT_PASSWORD=rootpw -e MARIADB_DATABASE=fhc_test \
  -e MARIADB_USER=fhc -e MARIADB_PASSWORD=fhcpw -p "127.0.0.1:$DB_PORT:3306" mariadb:11.4 >/dev/null || exit 1
for _ in $(seq 1 40); do root_sql "select 1" >/dev/null 2>&1 && break; sleep 3; done
root_sql "REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'fhc'@'%';
          GRANT SELECT, INSERT, UPDATE, DELETE ON fhc_test.* TO 'fhc'@'%'; FLUSH PRIVILEGES;" || exit 1

# A fake Google (OAuth, Play Developer API, signing certs) for play_billing.sh.
# Throwaway keys: one plays our service account, one plays Google's notification signer.
export FAKE_GOOGLE_DIR="$WORK/google"
mkdir -p "$FAKE_GOOGLE_DIR"
GOOGLE_FOR_PHP="$(cd "$FAKE_GOOGLE_DIR" && (pwd -W 2>/dev/null || pwd))"
openssl genrsa -out "$FAKE_GOOGLE_DIR/sa.pem" 2048 2>/dev/null
openssl genrsa -out "$FAKE_GOOGLE_DIR/rtdn.pem" 2048 2>/dev/null
MSYS2_ARG_CONV_EXCL="/CN=" openssl req -new -x509 -days 2 -subj "/CN=fake-google" -key "$FAKE_GOOGLE_DIR/rtdn.pem" -out "$FAKE_GOOGLE_DIR/rtdn.crt" 2>/dev/null
php -r 'file_put_contents($argv[3], json_encode(["kid-test" => file_get_contents($argv[2])]));
  file_put_contents($argv[4], json_encode(["type" => "service_account", "client_email" => "fhc-play@test.iam.gserviceaccount.com",
    "private_key" => file_get_contents($argv[1]), "token_uri" => "unused"]));' \
  "$GOOGLE_FOR_PHP/sa.pem" "$GOOGLE_FOR_PHP/rtdn.crt" "$GOOGLE_FOR_PHP/certs.json" "$GOOGLE_FOR_PHP/sa.json"
export GOOGLE_BASE="http://127.0.0.1:$GOOGLE_PORT"
export RTDN_AUDIENCE="https://staging.test/api/billing/play/rtdn"
export RECONCILE_KEY="test-reconcile-key-0123456789abcdef0123"

echo "Starting the PHP API on port $API_PORT"
cat > "$WORK/config.php" <<EOF
<?php
return [
  'app_env' => 'mariadb-api-test',
  'db' => ['dsn' => 'mysql:host=127.0.0.1;port=$DB_PORT;dbname=fhc_test;charset=utf8mb4', 'user' => 'fhc', 'pass' => 'fhcpw'],
  'session' => ['cookie_name' => 'fhc_test_session', 'lifetime_sec' => 3600],
  'storage' => ['private_media_root' => '$MEDIA_FOR_PHP', 'max_upload_bytes' => 200000],
  'app_origin' => 'https://staging.test',
  'ai' => ['url' => 'http://127.0.0.1:$AI_PORT', 'model' => 'gemma3:1b', 'token' => 'test-token', 'timeout_sec' => 10],
  'play' => ['package' => 'online.familyhubconnect.app', 'products' => ['premium_monthly' => ['monthly' => [null]], 'premium_yearly' => ['yearly' => [null]], 'family_hub_premium' => ['premium-monthly' => [null, 'premium-monthly-trial'], 'premium-yearly' => [null]]],
    'service_account_json' => '$GOOGLE_FOR_PHP/sa.json', 'api_base' => 'http://127.0.0.1:$GOOGLE_PORT', 'token_url' => 'http://127.0.0.1:$GOOGLE_PORT/token',
    'rtdn' => ['audience' => '$RTDN_AUDIENCE', 'push_email' => 'push@test.iam.gserviceaccount.com', 'certs_url' => 'http://127.0.0.1:$GOOGLE_PORT/certs'],
    'reconcile_key' => '$RECONCILE_KEY', 'lock_wait_sec' => 1],
  'mail' => ['transport' => 'log', 'log_path' => '$MEDIA_FOR_PHP/../mail.log', 'from' => 'noreply@staging.test'],
];
EOF
cat > "$WORK/router.php" <<EOF
<?php
\$_SERVER['FHC_CONFIG_PATH'] = __DIR__ . '/config.php';
require '$ROOT_FOR_PHP/deploy/cpanel-staging/api/index.php';
EOF
PHP_ARGS=()
EXT_DIR="$(dirname "$(php -r 'echo PHP_BINARY;')")/ext"
for ext in pdo_mysql mbstring fileinfo openssl; do
  php -m | grep -qix "$ext" || PHP_ARGS+=(-d "extension_dir=$EXT_DIR" -d "extension=$ext")
done
# A fake Ollama for the meal-ideas tests; touching $FAKE_AI_DOWN makes it fail.
export FAKE_AI_DOWN="$WORK/ai_down"
export FAKE_AI_LAST="$WORK/ai_last.json"  # the last request the fake received
FAKE_AI_DOWN="$(cd "$WORK" && (pwd -W 2>/dev/null || pwd))/ai_down" FAKE_AI_LAST="$(cd "$WORK" && (pwd -W 2>/dev/null || pwd))/ai_last.json" php -S "127.0.0.1:$AI_PORT" "$HERE/fake_ollama.php" >"$WORK/ai.log" 2>&1 &
AI_PID=$!
FAKE_GOOGLE_DIR="$GOOGLE_FOR_PHP" php -S "127.0.0.1:$GOOGLE_PORT" "$HERE/fake_google.php" >"$WORK/google.log" 2>&1 &
GOOGLE_PID=$!
php "${PHP_ARGS[@]}" -S "127.0.0.1:$API_PORT" "$WORK/router.php" >"$WORK/server.log" 2>&1 &
PHP_PID=$!
sleep 2
HEALTH=$(curl -s "$BASE/api/health")
if [[ "$HEALTH" != *'"db_reachable":true'* ]]; then
  echo "The API cannot reach the database: $HEALTH"
  exit 1
fi

STATUS_ALL=0
echo; echo "=== child_age_check.sh (schema before mariadb114_child_age_check.sql)"
load_schema "${BASE_SQL[@]}" && bash "$HERE/child_age_check.sh" || STATUS_ALL=1
echo; echo "=== managed_child.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/managed_child.sh" || STATUS_ALL=1
echo; echo "=== child_login.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/child_login.sh" || STATUS_ALL=1
echo; echo "=== child_page.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/child_page.sh" || STATUS_ALL=1
echo; echo "=== family_bank.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/family_bank.sh" || STATUS_ALL=1
echo; echo "=== accountability.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/accountability.sh" || STATUS_ALL=1
echo; echo "=== creator_studio.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/creator_studio.sh" || STATUS_ALL=1
echo; echo "=== media_attachments.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/media_attachments.sh" || STATUS_ALL=1
echo; echo "=== password_reset.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/password_reset.sh" || STATUS_ALL=1
echo; echo "=== loan_repayments.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/loan_repayments.sh" || STATUS_ALL=1
echo; echo "=== family_announcements.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/family_announcements.sh" || STATUS_ALL=1
echo; echo "=== location_sharing.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/location_sharing.sh" || STATUS_ALL=1
echo; echo "=== family_calendar.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/family_calendar.sh" || STATUS_ALL=1
echo; echo "=== meals_shopping.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/meals_shopping.sh" || STATUS_ALL=1
echo; echo "=== health_import_export.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/health_import_export.sh" || STATUS_ALL=1
echo; echo "=== digital_desk.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/digital_desk.sh" || STATUS_ALL=1
echo; echo "=== child_mode.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/child_mode.sh" || STATUS_ALL=1
echo; echo "=== play_billing.sh (full schema)"
load_schema "${ALL_SQL[@]}" && bash "$HERE/play_billing.sh" || STATUS_ALL=1

echo
[[ $STATUS_ALL -eq 0 ]] && echo "All MariaDB API suites passed." || echo "Some MariaDB API suites failed."
exit $STATUS_ALL
