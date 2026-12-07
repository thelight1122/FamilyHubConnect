# Shared helpers for the MariaDB API suites. Sourced by the suite scripts; run.sh sets
# BASE (API URL), CONTAINER (Docker MariaDB name) and SQL_DIR before they run.

PASS=0; FAIL=0
declare -A TOK CSRF
TMPBODY=$(mktemp)
trap 'rm -f "$TMPBODY"' EXIT

# sql "statement" -> query the test database as root, tab-separated, no headers.
sql() { docker exec "$CONTAINER" mariadb -uroot -prootpw fhc_test -N -e "$1"; }

# apply_sql FILE -> run one of hosting-proof-family/sql/*.sql against the test database.
apply_sql() { docker exec -i "$CONTAINER" mariadb -uroot -prootpw fhc_test < "$SQL_DIR/$1"; }

check() { # name expected actual
  if [[ "$3" == "$2" ]]; then PASS=$((PASS+1)); echo "  ok   $1"
  else FAIL=$((FAIL+1)); echo "  FAIL $1 (expected '$2', got '$3')"; fi
}

# jget path.to.field -> read a field from the last response body.
jget() {
  php -r '$j=json_decode(stream_get_contents(STDIN),true); $v=$j;
    foreach(explode(".",$argv[1]) as $k){ $v=is_array($v)&&array_key_exists($k,$v)?$v[$k]:null; }
    echo is_bool($v)?($v?"true":"false"):(is_array($v)?json_encode($v):(string)$v);' "$1" <<<"$BODY"
}

# member USER_ID FIELD -> a field of one member in the last /api/family/core response.
member() {
  php -r '$j=json_decode($argv[1],true);
    foreach($j["members"]??[] as $m){ if(($m["user_id"]??"")===$argv[2]){ $v=$m[$argv[3]]??null;
      echo is_bool($v)?($v?"true":"false"):(string)$v; } }' "$BODY" "$1" "$2"
}

# req ACTOR METHOD PATH [JSON] -> sets STATUS and BODY; keeps each actor's session cookie and CSRF token.
req() {
  local u=$1 m=$2 p=$3 d=${4:-}
  local args=(-s -D - -o "$TMPBODY" -X "$m" "$BASE$p" -H "Content-Type: application/json")
  [[ -n "${TOK[$u]:-}" ]] && args+=(-H "Cookie: fhc_test_session=${TOK[$u]}" -H "X-CSRF-Token: ${CSRF[$u]}")
  [[ -n "$d" ]] && args+=(--data "$d")
  local hdr; hdr=$(curl "${args[@]}")
  STATUS=$(sed -n '1s/^HTTP\/[0-9.]* \([0-9]*\).*/\1/p' <<<"$hdr")
  BODY=$(cat "$TMPBODY")
  local t; t=$(grep -i '^set-cookie: fhc_test_session=' <<<"$hdr" | sed 's/^[^=]*=\([^;]*\).*/\1/' | tr -d '\r')
  [[ -n "$t" && "$t" != "deleted" ]] && TOK[$u]=$t
  local c; c=$(jget csrf_token); [[ -n "$c" && "$c" != "null" ]] && CSRF[$u]=$c
  return 0
}

finish() { echo; echo "PASS=$PASS FAIL=$FAIL"; [[ $FAIL -eq 0 ]]; }
